// src/components/ReactionBar.js
import React, { useState } from "react";
import { apiService } from "../services/api";

const DEFAULT_TYPES = ["like", "love", "haha"];

export default function ReactionBar({
  itemId,
  model,                       // ex.: "publicacao"
  initialMyReaction = null,
  initialSummary = {},         // ex.: { like: 3, love: 1 }
  types = DEFAULT_TYPES,
  onUpdate,
  className = "reactions",
}) {
  const [myReaction, setMyReaction] = useState(initialMyReaction);
  const [summary, setSummary] = useState({ ...(initialSummary || {}) });
  const [loading, setLoading] = useState(false);

  const react = async (type) => {
    if (loading || !itemId || !model) return;
    setLoading(true);

    // otimista
    const prev = { myReaction, summary: { ...summary } };
    const willClear = myReaction === type;
    const nextMy = willClear ? null : type;
    const nextSum = { ...summary };
    if (myReaction) nextSum[myReaction] = Math.max(0, (nextSum[myReaction] || 0) - 1);
    if (nextMy) nextSum[nextMy] = (nextSum[nextMy] || 0) + 1;

    setMyReaction(nextMy);
    setSummary(nextSum);

    try {
      const res = await apiService.social.toggleReaction(itemId, model, type);
      if ("my_reaction" in res) setMyReaction(res.my_reaction);
      if (res?.reactions_summary) setSummary(res.reactions_summary);
      onUpdate?.(res);
    } catch (e) {
      // rollback
      setMyReaction(prev.myReaction);
      setSummary(prev.summary);
      console.error("toggleReaction failed", e);
    } finally {
      setLoading(false);
    }
  };

  const total = Object.values(summary).reduce((a, v) => a + (v || 0), 0);

  return (
    <div className={className}>
      {types.map((t) => (
        <button
          key={t}
          onClick={() => react(t)}
          disabled={loading}
          className={myReaction === t ? "active" : ""}
          title={t}
          style={{ marginRight: 8 }}
        >
          {t} {summary[t] || 0}
        </button>
      ))}
      <span style={{ marginLeft: 8 }}>Total: {total}</span>
    </div>
  );
}
