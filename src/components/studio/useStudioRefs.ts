import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/data-client";
import { fetchInstructors, fetchRooms, type Instructor, type StudioRoom } from "@/lib/studio";

/** Instructors, rooms and locations of the current studio (what the signed-in person may see). */
export function useStudioRefs(bizId: string | null) {
  const [instructors, setInstructors] = useState<Instructor[]>([]);
  const [rooms, setRooms] = useState<StudioRoom[]>([]);
  const [locations, setLocations] = useState<{ id: string; name: string }[]>([]);
  const reload = useCallback(async () => {
    if (!bizId) return;
    const [i, r, l] = await Promise.all([
      fetchInstructors(bizId),
      fetchRooms(bizId),
      supabase.from("locations").select("id, name").eq("user_id", bizId).order("name"),
    ]);
    setInstructors(i); setRooms(r); setLocations((l.data ?? []) as { id: string; name: string }[]);
  }, [bizId]);
  useEffect(() => { void reload(); }, [reload]);
  return { instructors, rooms, locations, reload };
}
