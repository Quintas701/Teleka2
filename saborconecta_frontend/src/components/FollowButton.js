// src/components/FollowButton.js
import React, { useState } from "react";
import { apiService } from "../services/api";

export default function FollowButton({
  followedType = "user",
  followedId,
  initialIsFollowing = false,
  initialCount = 0,
  onUpdate,
  className = "btn",
  labels = { follow: "Seguir", following: "A seguir" },
}) {
  const [isFollowing, setIsFollowing] = useState(!!initialIsFollowing);
  const [count, setCount] = useState(initialCount ?? 0);
  const [loading, setLoading] = useState(false);

  const handleToggle = async () => {
    if (loading || !followedId) return;
    setLoading(true);

    // otimista
    const next = !isFollowing;
    setIsFollowing(next);
    setCount((c) => c + (next ? 1 : -1));

    try {
      const res = await apiService.social.toggleFollow(followedType, followedId);
      if (typeof res?.is_following === "boolean") setIsFollowing(res.is_following);
      if (typeof res?.followers_count === "number") setCount(res.followers_count);
      onUpdate?.(res);
    } catch (e) {
      // rollback
      setIsFollowing(!next);
      setCount((c) => c + (next ? -1 : 1));
      console.error("toggleFollow failed", e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <button onClick={handleToggle} disabled={loading} className={className}>
      {isFollowing ? labels.following : labels.follow} {loading ? "…" : ""}
      <span style={{ marginLeft: 8 }}>• {count}</span>
    </button>
  );
}
