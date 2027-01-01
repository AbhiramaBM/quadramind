from typing import List, Optional, Union

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from auth import current_user, require_admin
from engine import psychology_kb, retrieval

router = APIRouter(prefix="/api/knowledge")


class KnowledgeIn(BaseModel):
    knowledge_id: Optional[str] = Field(default=None, max_length=64)
    topic: str = Field(min_length=2, max_length=80)
    subtopic: str = Field(min_length=2, max_length=120)
    concept_title: str = Field(min_length=2, max_length=160)
    detailed_explanation: str = Field(min_length=10, max_length=6000)
    practical_examples: Union[List[str], str] = Field(default_factory=list)
    psychological_approach: str = Field(min_length=2, max_length=120)
    source_title: str = Field(min_length=2, max_length=240)
    author: str = Field(min_length=2, max_length=200)
    publication_year: str = Field(min_length=4, max_length=10)
    source_url: str = Field(min_length=4, max_length=500)
    publication_type: str = Field(min_length=2, max_length=120)
    licence: str = Field(min_length=2, max_length=240)
    keywords: str = Field(default="", max_length=500)
    related_concepts: Union[List[str], str] = Field(default_factory=list)


class VerifyIn(BaseModel):
    status: str = Field(default="verified", pattern="^(verified|rejected)$")
    note: str = Field(default="", max_length=400)


class ImportIn(BaseModel):
    entries: List[KnowledgeIn] = Field(min_length=1, max_length=100)


@router.get("/topics")
def topics(u=Depends(current_user)):
    return {"topics": psychology_kb.topic_counts(), "all_topics": psychology_kb.TOPICS}


@router.get("")
async def search_knowledge(
    q: str = "",
    topic: str = "",
    approach: str = "",
    verified_only: bool = False,
    limit: int = Query(20, ge=1, le=100),
    u=Depends(current_user),
):
    if q.strip():
        items = await retrieval.hybrid_search(q.strip(), topic=topic or None, approach=approach or None, verified_only=verified_only, top_k=limit)
    else:
        items = retrieval.search("", topic=topic or None, approach=approach or None, verified_only=verified_only, top_k=limit)
    return {"total": len(items), "items": items}


@router.get("/sources")
def sources(u=Depends(require_admin)):
    return {"items": psychology_kb.list_sources()}


@router.get("/{knowledge_id}")
def one(knowledge_id: str, u=Depends(current_user)):
    entry = psychology_kb.get_entry(knowledge_id)
    if not entry:
        raise HTTPException(404, "Knowledge entry not found.")
    return entry


@router.post("")
def create(p: KnowledgeIn, u=Depends(require_admin)):
    data = p.model_dump()
    if data.get("knowledge_id") and psychology_kb.get_entry(data["knowledge_id"]):
        raise HTTPException(409, "A knowledge entry with that ID already exists.")
    return psychology_kb.upsert_entry(data, is_new=True)


@router.put("/{knowledge_id}")
def update(knowledge_id: str, p: KnowledgeIn, u=Depends(require_admin)):
    if not psychology_kb.get_entry(knowledge_id):
        raise HTTPException(404, "Knowledge entry not found.")
    data = p.model_dump()
    data["knowledge_id"] = knowledge_id
    return psychology_kb.upsert_entry(data, is_new=False)


@router.delete("/{knowledge_id}")
def remove(knowledge_id: str, u=Depends(require_admin)):
    if not psychology_kb.delete_entry(knowledge_id):
        raise HTTPException(404, "Knowledge entry not found.")
    return {"ok": True}


@router.post("/{knowledge_id}/verify")
def verify(knowledge_id: str, p: VerifyIn, u=Depends(require_admin)):
    entry = psychology_kb.verify_entry(knowledge_id, force_status=p.status, custom_note=p.note)
    if not entry:
        raise HTTPException(404, "Knowledge entry not found.")
    return entry


@router.post("/import")
def bulk_import(p: ImportIn, u=Depends(require_admin)):
    created, updated, failed = [], [], []
    for item in p.entries:
        data = item.model_dump()
        try:
            kid = (data.get("knowledge_id") or "").strip()
            exists = bool(kid and psychology_kb.get_entry(kid))
            res = psychology_kb.upsert_entry(data, is_new=not exists)
            (updated if exists else created).append(res["knowledge_id"])
        except Exception as e:
            failed.append({"knowledge_id": data.get("knowledge_id"), "error": str(e)})
    return {"created": len(created), "updated": len(updated), "failed": failed, "ids": created + updated}
