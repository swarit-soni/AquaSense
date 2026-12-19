"""STAIR (Structure-Aware Information Retriever) — Hierarchical ToC Beam-Search Index.

Implements structure-aware retrieval inspired by IBM's STAIR architecture:
1. Preserves global document hierarchy via path-based identifiers:
   e.g. "BIS_IS_10500_2012 > Table_1_Organoleptic_Physical > Clause_4_2_Turbidity"
        "HISTORICAL_USGS_ARCHIVE > Potomac_Basin > USGS-POTOMAC-DC > WINTER > EP_2026-..."
2. Embeds every node into a compact dense semantic vector (TF-IDF + TruncatedSVD,
   L2-normalized) and propagates descendant semantics bottom-up into parent ToC nodes.
3. Retrieves via Top-Down Beam Search along the Table of Contents tree, combining:
   - Hierarchical path traversal probability (root -> chapter -> section -> leaf)
   - Direct leaf semantic similarity
   - Domain metadata alignment (WaterParameter, ContaminationPatternType, docType)
"""

from __future__ import annotations

import logging
import pickle
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer

from app.stair.corpus import PUBLIC_DATA_DIR, build_full_stair_corpus
from app.stair.schemas import (
    StairDocType,
    StairIndexStats,
    StairNode,
    StairSearchHit,
    StairSearchRequest,
    StairSearchResponse,
)

logger = logging.getLogger(__name__)

DEFAULT_INDEX_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "stair_index.pkl"


def _normalize_rows(mat: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    norms = np.where(norms < 1e-12, 1.0, norms)
    return mat / norms


class StairRetriever:
    """Structure-Aware Information Retriever with hierarchical ToC beam search."""

    def __init__(
        self,
        data_dir: Path | None = None,
        index_path: Path | None = None,
        embedding_dim: int = 96,
    ) -> None:
        self.data_dir = data_dir or PUBLIC_DATA_DIR
        self.index_path = index_path or DEFAULT_INDEX_PATH
        self.target_dim = embedding_dim

        self._nodes: list[StairNode] = []
        self._node_by_id: dict[str, StairNode] = {}
        self._idx_by_id: dict[str, int] = {}
        self._root_ids: list[str] = []

        self._vectorizer: TfidfVectorizer | None = None
        self._svd: TruncatedSVD | None = None
        self._leaf_embeddings: np.ndarray | None = None
        self._hier_embeddings: np.ndarray | None = None
        self._tfidf_matrix: Any = None
        self._stats: StairIndexStats | None = None

    @property
    def is_built(self) -> bool:
        return self._stats is not None and len(self._nodes) > 0

    def ensure_ready(self) -> StairIndexStats:
        """Load persisted STAIR index if available, otherwise build and embed it on the fly."""
        if self.is_built and self._stats is not None:
            return self._stats
        if self.index_path.is_file():
            try:
                self.load(self.index_path)
                if self._stats is not None:
                    return self._stats
            except Exception as exc:
                logger.warning("Failed to load persisted STAIR index, rebuilding: %s", exc)
        return self.build_index(persist=True)

    def build_index(
        self,
        nodes: list[StairNode] | None = None,
        public_summary: dict[str, Any] | None = None,
        persist: bool = True,
    ) -> StairIndexStats:
        """Build and embed the full hierarchical STAIR tree."""
        t0 = time.perf_counter()
        if nodes is None:
            nodes, pub_sum = build_full_stair_corpus(self.data_dir)
        else:
            pub_sum = public_summary or {}

        self._nodes = nodes
        self._node_by_id = {n.nodeId: n for n in nodes}
        self._idx_by_id = {n.nodeId: idx for idx, n in enumerate(nodes)}
        self._root_ids = [n.nodeId for n in nodes if n.parentId is None]

        # Rich structural text per node: path tokens + title + summary + content + metadata tags
        corpus_texts: list[str] = []
        for n in nodes:
            meta_tokens = []
            for key in ("parameters", "breachedParameters", "patternTypes", "labTests"):
                vals = n.metadata.get(key)
                if isinstance(vals, list):
                    meta_tokens.extend(str(v) for v in vals)
            for key in ("stationCode", "district", "season", "clause"):
                val = n.metadata.get(key)
                if val:
                    meta_tokens.append(str(val))
            path_text = " ".join(n.breadcrumb).replace("_", " ")
            combined = f"{path_text}. {n.title}. {n.summary} {n.content} {' '.join(meta_tokens)}"
            corpus_texts.append(combined)

        self._vectorizer = TfidfVectorizer(
            ngram_range=(1, 2),
            max_features=8000,
            sublinear_tf=True,
            stop_words="english",
        )
        tfidf = self._vectorizer.fit_transform(corpus_texts)
        self._tfidf_matrix = tfidf

        n_samples, n_features = tfidf.shape
        effective_dim = max(2, min(self.target_dim, n_samples - 1, n_features - 1))
        self._svd = TruncatedSVD(n_components=effective_dim, random_state=42)
        raw_dense = self._svd.fit_transform(tfidf).astype(np.float32)
        self._leaf_embeddings = _normalize_rows(raw_dense)

        # Bottom-up hierarchical embedding propagation:
        # Each parent node's ToC routing vector blends its own embedding with the mean of its subtree.
        hier = self._leaf_embeddings.copy()
        max_level = max((n.level for n in nodes), default=0)
        for lvl in range(max_level - 1, -1, -1):
            for n in nodes:
                if n.level != lvl or not n.childrenIds:
                    continue
                child_idxs = [
                    self._idx_by_id[cid] for cid in n.childrenIds if cid in self._idx_by_id
                ]
                if not child_idxs:
                    continue
                idx = self._idx_by_id[n.nodeId]
                child_mean = np.mean(hier[child_idxs], axis=0)
                blended = 0.55 * hier[idx] + 0.45 * child_mean
                norm = float(np.linalg.norm(blended))
                hier[idx] = blended / norm if norm > 1e-12 else blended
        self._hier_embeddings = hier

        elapsed = round(time.perf_counter() - t0, 3)
        leaf_count = sum(1 for n in nodes if not n.childrenIds)
        doc_counts = dict(Counter(n.docType.value for n in nodes))

        self._stats = StairIndexStats(
            builtAt=datetime.now(timezone.utc),
            buildDurationSeconds=elapsed,
            totalNodes=len(nodes),
            leafNodes=leaf_count,
            maxDepth=max_level,
            embeddingDim=effective_dim,
            docTypeCounts=doc_counts,
            publicDataSummary=pub_sum,
        )

        if persist:
            self.save(self.index_path)

        return self._stats

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "nodes": [n.model_dump(mode="json") for n in self._nodes],
            "vectorizer": self._vectorizer,
            "svd": self._svd,
            "tfidf_matrix": self._tfidf_matrix,
            "leaf_embeddings": self._leaf_embeddings,
            "hier_embeddings": self._hier_embeddings,
            "stats": self._stats.model_dump(mode="json") if self._stats else None,
        }
        with path.open("wb") as fh:
            pickle.dump(payload, fh)

    def load(self, path: Path) -> None:
        with path.open("rb") as fh:
            payload = pickle.load(fh)
        self._nodes = [StairNode.model_validate(d) for d in payload["nodes"]]
        self._node_by_id = {n.nodeId: n for n in self._nodes}
        self._idx_by_id = {n.nodeId: idx for idx, n in enumerate(self._nodes)}
        self._root_ids = [n.nodeId for n in self._nodes if n.parentId is None]
        self._vectorizer = payload["vectorizer"]
        self._svd = payload["svd"]
        self._tfidf_matrix = payload["tfidf_matrix"]
        self._leaf_embeddings = payload["leaf_embeddings"]
        self._hier_embeddings = payload["hier_embeddings"]
        self._stats = (
            StairIndexStats.model_validate(payload["stats"]) if payload.get("stats") else None
        )

    def _embed_query(self, query: str) -> tuple[np.ndarray, Any]:
        assert self._vectorizer is not None and self._svd is not None
        q_tfidf = self._vectorizer.transform([query])
        q_dense = self._svd.transform(q_tfidf).astype(np.float32)
        q_dense = _normalize_rows(q_dense)[0]
        return q_dense, q_tfidf

    def _node_similarity(
        self,
        node_id: str,
        q_dense: np.ndarray,
        q_tfidf: Any,
        use_hierarchical: bool,
    ) -> float:
        idx = self._idx_by_id[node_id]
        emb_mat = self._hier_embeddings if use_hierarchical else self._leaf_embeddings
        assert emb_mat is not None and self._tfidf_matrix is not None
        dense_sim = float(np.dot(emb_mat[idx], q_dense))
        # Exact lexical TF-IDF cosine keeps parameter names / clause codes sharp
        lex_sim = float(self._tfidf_matrix[idx].dot(q_tfidf.T).toarray()[0, 0])
        return max(0.0, 0.55 * dense_sim + 0.45 * lex_sim)

    @staticmethod
    def _metadata_alignment(
        node: StairNode,
        parameters: list[str] | None,
        pattern_type: str | None,
    ) -> float:
        score = 0.0
        parts = 0
        if parameters:
            parts += 1
            node_params = set(node.metadata.get("parameters", [])) | set(
                node.metadata.get("breachedParameters", [])
            )
            req_params = {p.upper() for p in parameters}
            if node_params and req_params:
                overlap = len(node_params & req_params) / len(req_params)
                score += overlap
        if pattern_type:
            parts += 1
            node_pats = {str(p).upper() for p in node.metadata.get("patternTypes", [])}
            if pattern_type.upper() in node_pats:
                score += 1.0
        return score / parts if parts > 0 else 0.0

    def search(
        self,
        request: StairSearchRequest,
        exclude_station_date: tuple[str, str] | None = None,
    ) -> StairSearchResponse:
        """Execute STAIR top-down beam-search traversal over the Table of Contents tree."""
        self.ensure_ready()
        t0 = time.perf_counter()

        q_dense, q_tfidf = self._embed_query(request.query)
        allowed_types = set(request.docTypes) if request.docTypes else None

        # Step 1: Score root documents
        roots = [
            rid
            for rid in self._root_ids
            if allowed_types is None or self._node_by_id[rid].docType in allowed_types
        ]
        if not roots:
            return StairSearchResponse(
                query=request.query,
                latencyMs=round((time.perf_counter() - t0) * 1000.0, 3),
                traversedNodes=0,
                hits=[],
            )

        traversed = 0
        # Active beam holds tuples of (node_id, cumulative_path_score)
        beam: list[tuple[str, float]] = []
        for rid in roots:
            traversed += 1
            sim = self._node_similarity(rid, q_dense, q_tfidf, use_hierarchical=True)
            meta = self._metadata_alignment(
                self._node_by_id[rid], request.parameters, request.patternType
            )
            beam.append((rid, 0.8 * sim + 0.2 * meta))

        beam.sort(key=lambda item: item[1], reverse=True)
        beam = beam[: max(request.beamWidth, len(roots))]

        # Step 2: Top-down beam expansion down the document hierarchy
        leaf_candidates: dict[str, float] = {}
        visited: set[str] = set()

        while beam:
            next_level: list[tuple[str, float]] = []
            for node_id, parent_path_score in beam:
                if node_id in visited:
                    continue
                visited.add(node_id)
                node = self._node_by_id[node_id]

                if not node.childrenIds:
                    leaf_candidates[node_id] = max(
                        leaf_candidates.get(node_id, 0.0), parent_path_score
                    )
                    continue

                scored_children: list[tuple[str, float]] = []
                for cid in node.childrenIds:
                    child = self._node_by_id.get(cid)
                    if child is None:
                        continue
                    if allowed_types is not None and child.docType not in allowed_types:
                        continue
                    traversed += 1
                    c_sim = self._node_similarity(
                        cid, q_dense, q_tfidf, use_hierarchical=bool(child.childrenIds)
                    )
                    c_meta = self._metadata_alignment(
                        child, request.parameters, request.patternType
                    )
                    c_path_score = 0.40 * parent_path_score + 0.45 * c_sim + 0.15 * c_meta
                    scored_children.append((cid, c_path_score))

                scored_children.sort(key=lambda item: item[1], reverse=True)
                # Keep wider beam at leaf-parent level so topK is richly populated
                keep = max(request.beamWidth, request.topK)
                for cid, c_score in scored_children[:keep]:
                    if not self._node_by_id[cid].childrenIds:
                        leaf_candidates[cid] = max(leaf_candidates.get(cid, 0.0), c_score)
                    else:
                        next_level.append((cid, c_score))

            next_level.sort(key=lambda item: item[1], reverse=True)
            beam = next_level[: max(request.beamWidth * 2, request.topK)]

        # Step 3: Final leaf scoring combining path_score + semantic_score + metadata alignment
        hits: list[StairSearchHit] = []
        for nid, p_score in leaf_candidates.items():
            node = self._node_by_id[nid]
            if exclude_station_date is not None:
                ex_st, ex_dt = exclude_station_date
                if (
                    node.metadata.get("stationCode") == ex_st
                    and node.metadata.get("date") == ex_dt
                ):
                    continue

            sem_score = self._node_similarity(nid, q_dense, q_tfidf, use_hierarchical=False)
            meta_score = self._metadata_alignment(node, request.parameters, request.patternType)
            if request.parameters or request.patternType:
                final_score = 0.40 * p_score + 0.35 * sem_score + 0.25 * meta_score
            else:
                final_score = 0.45 * p_score + 0.55 * sem_score

            hits.append(
                StairSearchHit(
                    nodeId=node.nodeId,
                    path=node.path,
                    breadcrumb=node.breadcrumb,
                    title=node.title,
                    docType=node.docType,
                    score=round(final_score, 4),
                    pathScore=round(p_score, 4),
                    semanticScore=round(sem_score, 4),
                    metadataScore=round(meta_score, 4),
                    summary=node.summary,
                    content=node.content,
                    metadata=node.metadata,
                )
            )

        hits.sort(key=lambda h: h.score, reverse=True)
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)

        return StairSearchResponse(
            query=request.query,
            latencyMs=elapsed_ms,
            traversedNodes=traversed,
            hits=hits[: request.topK],
        )

    def stats(self) -> StairIndexStats:
        return self.ensure_ready()


# Singleton STAIR retriever shared by System-2, Backtester, and FastAPI router
stair_retriever = StairRetriever()
