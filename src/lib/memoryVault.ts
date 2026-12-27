export interface MemoryItem {
  id: string;
  text: string;
  category: "preference" | "fact" | "project" | "note";
  createdAt: string;
}

const MEMORY_STORAGE_KEY = "naika_persistent_memory_v1";
const MAX_MEMORIES = 40;

export function loadMemories(): MemoryItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && typeof m.id === "string" && typeof m.text === "string" && m.text.trim())
      .slice(0, MAX_MEMORIES);
  } catch {
    return [];
  }
}

export function saveMemories(items: MemoryItem[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_MEMORIES)));
  } catch {
    // ignore storage quota errors
  }
}

export function addMemory(
  text: string,
  category: MemoryItem["category"] = "note"
): MemoryItem[] {
  const clean = text.trim().slice(0, 320);
  if (!clean) return loadMemories();
  const current = loadMemories();
  if (current.some((m) => m.text.toLowerCase() === clean.toLowerCase())) {
    return current;
  }
  const next: MemoryItem[] = [
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text: clean,
      category,
      createdAt: new Date().toLocaleString(),
    },
    ...current,
  ].slice(0, MAX_MEMORIES);
  saveMemories(next);
  return next;
}

export function removeMemory(id: string): MemoryItem[] {
  const next = loadMemories().filter((m) => m.id !== id);
  saveMemories(next);
  return next;
}

export function clearMemories(): MemoryItem[] {
  saveMemories([]);
  return [];
}

/**
 * Automatically detects user facts, preferences, and explicit instructions asking
 * Naika to remember/save details in English, Tamil, or Tanglish.
 */
export function extractMemoryFromPrompt(prompt: string): string | null {
  const trimmed = prompt.trim();
  const patterns: RegExp[] = [
    /^(?:please\s+)?(?:remember\s+(?:that\s+)?|save\s+(?:this\s+|to\s+memory\s*)?:?\s*|note\s+that\s+)(.+)$/i,
    /^(?:my\s+name\s+is\s+.+|call\s+me\s+.+|i\s+am\s+(?!asking|trying|looking).+|i\s+like\s+.+|i\s+love\s+.+|i\s+prefer\s+.+|my\s+favorite\s+.+|always\s+(?:speak|reply|answer|use)\s+.+)$/i,
    /(?:ஞாபகம்\s*வச்சுக்க(?:ோ)?|சேவ்\s*பண்ணு(?:ங்க)?|நினைவில்\s*வச்சுக்க(?:ோ)?)\s*[:\-]?\s*(.+)$/i,
    /^(.+)\s*(?:என்று\s*)?(?:ஞாபகம்\s*வச்சுக்க(?:ோ)?|சேவ்\s*பண்ணு(?:ங்க)?|நினைவில்\s*வச்சுக்க(?:ோ)?)$/i,
    /^(?:என்\s*பெயர்\s+.+|எனக்கு\s+.+\s*பிடிக்கும்|எப்போதும்\s+.+|en\s+peru\s+.+|enakku\s+.+\s*pidikkum)$/i,
  ];

  for (const re of patterns) {
    const match = trimmed.match(re);
    if (match) {
      const candidate = (match[1] || match[0]).trim();
      if (candidate.length >= 3 && candidate.length <= 280) {
        return candidate;
      }
    }
  }
  return null;
}

export function buildMemoryContextBlock(items: MemoryItem[]): string {
  if (items.length === 0) return "";
  const lines = items.slice(0, 20).map((m, i) => `${i + 1}. ${m.text}`);
  return `Saved User Memory (always keep these facts & preferences in mind to understand the user fast):\n${lines.join("\n")}`;
}
