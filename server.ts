import "dotenv/config";
import express, { type Request, type Response } from "express";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { registerDatabaseApi } from "./server/api.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DISCOGS_USER_AGENT = "SleeveNoteArchiveStudio/1.0 +https://sleevenote.app";
const MUSICBRAINZ_USER_AGENT = "SleeveNoteArchiveStudio/1.0 (contact@sleevenote.app)";
const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

interface ResolvedAlbumPayload {
  source: string;
  title: string;
  artist: string;
  genre: string;
  personnel: string;
  originalLabel: string;
  originalYear: string;
  originalRegion: string;
  reissueLabel: string;
  reissueYear: string;
  reissueRegion: string;
  catalogNumber: string;
  format: string;
  notes: string;
  coverArtCredit: string;
  coverIllustration?: string;
  coverPhotography?: string;
  coverDesign?: string;
  productionCredits?: string;
  coverUrl: string;
  allImages: string[];
  tracklist: string[];
}

function isPrivateOrDisallowedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, aStr, bStr] = ipv4Match;
    const a = Number(aStr);
    const b = Number(bStr);
    if (
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a === 0
    ) {
      return true;
    }
  }
  return false;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12000
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)));
}

function extractMetaTag(html: string, nameOrProp: string): string {
  const escaped = nameOrProp.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["']`,
      "i"
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["']`,
      "i"
    ),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeHtmlEntities(m[1]).trim();
  }
  return "";
}

function formatTrackDurationSeconds(totalSec?: number): string {
  if (typeof totalSec !== "number" || !Number.isFinite(totalSec) || totalSec <= 0) return "";
  const rounded = Math.round(totalSec);
  if (rounded <= 0) return "";
  const hours = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatTrackDurationMs(ms?: number): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "";
  return formatTrackDurationSeconds(ms / 1000);
}

function normalizeTrackDurationStr(raw?: string): string {
  const s = (raw ?? "").trim();
  if (!s) return "";
  const m = s.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
  if (!m) return "";
  const h = m[1] ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (!Number.isFinite(min) || !Number.isFinite(sec) || sec >= 60) return "";
  if (h === 0 && min === 0 && sec === 0) return "";
  return h > 0
    ? `${h}:${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${min}:${String(sec).padStart(2, "0")}`;
}

async function lookupItunesAlbum(
  id: string,
  country?: string
): Promise<ResolvedAlbumPayload | null> {
  const tryLookup = async (cc?: string) => {
    const qs = new URLSearchParams({ id, entity: "song" });
    if (cc) qs.set("country", cc);
    const resp = await fetchWithTimeout(`https://itunes.apple.com/lookup?${qs.toString()}`);
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      resultCount?: number;
      results?: Array<{
        wrapperType?: string;
        collectionName?: string;
        artistName?: string;
        releaseDate?: string;
        primaryGenreName?: string;
        artworkUrl100?: string;
        copyright?: string;
        trackName?: string;
        trackNumber?: number;
        trackTimeMillis?: number;
      }>;
    };
    if (!data.results || data.results.length === 0) return null;
    return data.results;
  };

  let results = await tryLookup(country);
  if (!results && country) {
    results = await tryLookup(undefined);
  }
  if (!results) return null;

  const album = results.find((r) => r.wrapperType === "collection") ?? results[0];
  if (!album) return null;

  let trackRows = results.filter((r) => r.wrapperType === "track" && r.trackName);
  if (trackRows.length === 0 && country) {
    const usResults = await tryLookup(undefined);
    if (usResults) {
      const usTracks = usResults.filter((r) => r.wrapperType === "track" && r.trackName);
      if (usTracks.length > 0) {
        trackRows = usTracks;
      }
    }
  }

  const tracks = trackRows.map((t) => {
    const dur = formatTrackDurationMs(t.trackTimeMillis);
    return `${t.trackNumber ? `${t.trackNumber}. ` : ""}${t.trackName}${dur ? ` - ${dur}` : ""}`;
  });

  const label = (album.copyright ?? "")
    .replace(/^℗\s*\d{4}\s*/i, "")
    .replace(/^©\s*\d{4}\s*/i, "")
    .split(",")[0]
    .trim();

  const cover = (album.artworkUrl100 ?? "").replace(/\/\d+x\d+bb\./, "/1200x1200bb.");
  const year = album.releaseDate ? album.releaseDate.slice(0, 4) : "";

  return {
    source: "apple_music",
    title: album.collectionName ?? "",
    artist: album.artistName ?? "",
    genre: album.primaryGenreName ?? "",
    personnel: album.artistName ?? "",
    originalLabel: label,
    originalYear: year,
    originalRegion: country ? country.toUpperCase() : "JP",
    reissueLabel: "",
    reissueYear: "",
    reissueRegion: "",
    catalogNumber: "",
    format: "Apple Music",
    notes: [
      year ? `${year}年发行` : "",
      tracks.length > 0 ? `共 ${tracks.length} 首曲目` : "",
      album.copyright || "",
    ]
      .filter(Boolean)
      .join(" · "),
    coverArtCredit: "",
    coverUrl: cover,
    allImages: cover ? [cover] : [],
    tracklist: tracks,
  };
}

async function enrichFromItunesByTerm(
  artist: string,
  title: string
): Promise<{
  title?: string;
  artist?: string;
  coverUrl?: string;
  label?: string;
  genre?: string;
  year?: string;
  tracklist?: string[];
} | null> {
  const term = `${artist} ${title}`.trim();
  if (!term) return null;
  try {
    const resp = await fetchWithTimeout(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=album&limit=5`
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      results?: Array<{
        collectionId?: number;
        collectionName?: string;
        artistName?: string;
        releaseDate?: string;
        primaryGenreName?: string;
        artworkUrl100?: string;
        copyright?: string;
      }>;
    };
    const items = data.results ?? [];
    const lowerTitle = title.toLowerCase();
    const match =
      (lowerTitle
        ? items.find((i) => (i.collectionName ?? "").toLowerCase().includes(lowerTitle))
        : undefined) ?? items[0];
    if (!match) return null;
    const label = (match.copyright ?? "")
      .replace(/^℗\s*\d{4}\s*/i, "")
      .replace(/^©\s*\d{4}\s*/i, "")
      .split(",")[0]
      .trim();

    let tracklist: string[] = [];
    if (match.collectionId) {
      const full = await lookupItunesAlbum(String(match.collectionId));
      if (full?.tracklist?.length) {
        tracklist = full.tracklist;
      }
    }

    return {
      title: match.collectionName,
      artist: match.artistName,
      coverUrl: (match.artworkUrl100 ?? "").replace(/\/\d+x\d+bb\./, "/1200x1200bb."),
      label,
      genre: match.primaryGenreName,
      year: match.releaseDate ? match.releaseDate.slice(0, 4) : undefined,
      tracklist,
    };
  } catch {
    return null;
  }
}

async function lookupDeezerAlbum(id: string): Promise<ResolvedAlbumPayload | null> {
  const resp = await fetchWithTimeout(`https://api.deezer.com/album/${encodeURIComponent(id)}`);
  if (!resp.ok) return null;
  const album = (await resp.json()) as {
    error?: unknown;
    title?: string;
    label?: string;
    release_date?: string;
    cover_xl?: string;
    cover_big?: string;
    artist?: { name?: string };
    contributors?: Array<{ name?: string }>;
    genres?: { data?: Array<{ name?: string }> };
    tracks?: { data?: Array<{ title?: string; duration?: number }> };
  };
  if (album.error || !album.title) return null;

  const personnel = Array.from(
    new Set(
      [album.artist?.name ?? "", ...(album.contributors ?? []).map((c) => c.name ?? "")].filter(
        Boolean
      )
    )
  );
  const cover = album.cover_xl ?? album.cover_big ?? "";
  const tracks = (album.tracks?.data ?? []).map((t, i) => {
    const dur = formatTrackDurationSeconds(t.duration);
    return `${i + 1}. ${t.title ?? ""}${dur ? ` - ${dur}` : ""}`;
  });
  const year = album.release_date ? album.release_date.slice(0, 4) : "";

  return {
    source: "deezer",
    title: album.title ?? "",
    artist: album.artist?.name ?? "",
    genre: (album.genres?.data ?? [])
      .map((g) => g.name)
      .filter(Boolean)
      .slice(0, 2)
      .join(" / "),
    personnel: personnel.join(" / "),
    originalLabel: album.label ?? "",
    originalYear: year,
    originalRegion: "JP",
    reissueLabel: "",
    reissueYear: "",
    reissueRegion: "",
    catalogNumber: "",
    format: "Deezer",
    notes: [
      year ? `${year}年发行` : "",
      album.label ? `厂牌：${album.label}` : "",
      tracks.length > 0 ? `共 ${tracks.length} 首曲目` : "",
    ]
      .filter(Boolean)
      .join(" · "),
    coverArtCredit: "",
    coverUrl: cover,
    allImages: cover ? [cover] : [],
    tracklist: tracks,
  };
}

async function lookupDeezerPlaylist(id: string): Promise<ResolvedAlbumPayload | null> {
  const resp = await fetchWithTimeout(`https://api.deezer.com/playlist/${encodeURIComponent(id)}`);
  if (!resp.ok) return null;
  const playlist = (await resp.json()) as {
    error?: unknown;
    title?: string;
    description?: string;
    creation_date?: string;
    picture_xl?: string;
    picture_big?: string;
    creator?: { name?: string };
    tracks?: { data?: Array<{ title?: string; artist?: { name?: string } }> };
  };
  if (playlist.error || !playlist.title) return null;

  const cover = playlist.picture_xl ?? playlist.picture_big ?? "";
  const tracks = (playlist.tracks?.data ?? []).map((t, i) => {
    const artistPart = t.artist?.name ? ` — ${t.artist.name}` : "";
    return `${i + 1}. ${t.title ?? ""}${artistPart}`;
  });
  const year = playlist.creation_date ? playlist.creation_date.slice(0, 4) : "";

  return {
    source: "deezer",
    title: playlist.title ?? "",
    artist: playlist.creator?.name ?? "",
    genre: "Playlist",
    personnel: playlist.creator?.name ?? "",
    originalLabel: "Deezer Playlist",
    originalYear: year,
    originalRegion: "JP",
    reissueLabel: "",
    reissueYear: "",
    reissueRegion: "",
    catalogNumber: "",
    format: "Deezer 播放列表",
    notes:
      playlist.description?.trim() ||
      (tracks.length > 0 ? `播放列表 · 共 ${tracks.length} 首曲目` : "Deezer 播放列表"),
    coverArtCredit: "",
    coverUrl: cover,
    allImages: cover ? [cover] : [],
    tracklist: tracks,
  };
}

async function lookupMusicBrainzRelease(mbid: string): Promise<ResolvedAlbumPayload | null> {
  const resp = await fetchWithTimeout(
    `https://musicbrainz.org/ws/2/release/${encodeURIComponent(
      mbid
    )}?inc=artists+labels+recordings+artist-credits+release-groups&fmt=json`,
    {
      headers: {
        "User-Agent": MUSICBRAINZ_USER_AGENT,
        Accept: "application/json",
      },
    }
  );
  if (!resp.ok) return null;
  const rel = (await resp.json()) as {
    id: string;
    title?: string;
    date?: string;
    country?: string;
    "artist-credit"?: Array<{ name?: string; artist?: { name?: string } }>;
    "label-info"?: Array<{ "catalog-number"?: string; label?: { name?: string } }>;
    "release-group"?: { "first-release-date"?: string };
    media?: Array<{
      format?: string;
      tracks?: Array<{
        title?: string;
        number?: string;
        length?: number;
        recording?: { length?: number };
      }>;
    }>;
  };

  const artist = (rel["artist-credit"] ?? [])
    .map((ac) => ac.name || ac.artist?.name || "")
    .filter(Boolean)
    .join(" / ");
  const firstYear = rel["release-group"]?.["first-release-date"]?.slice(0, 4) ?? "";
  const relYear = rel.date?.slice(0, 4) ?? "";
  const labelName = rel["label-info"]?.[0]?.label?.name ?? "";
  const catno = rel["label-info"]?.[0]?.["catalog-number"] ?? "";
  const isReissue = Boolean(firstYear && relYear && firstYear !== relYear);
  const cover = `https://coverartarchive.org/release/${rel.id}/front-500`;
  const format = (rel.media ?? []).map((m) => m.format).filter(Boolean).join(", ");

  return {
    source: "musicbrainz",
    title: rel.title ?? "",
    artist,
    genre: "",
    personnel: artist,
    originalLabel: labelName,
    originalYear: firstYear || relYear,
    originalRegion: rel.country || "JP",
    reissueLabel: isReissue ? labelName : "",
    reissueYear: isReissue ? relYear : "",
    reissueRegion: isReissue ? rel.country ?? "" : "",
    catalogNumber: catno,
    format: format || "MusicBrainz",
    notes: format ? `发行媒介：${format}` : "",
    coverArtCredit: "",
    coverUrl: cover,
    allImages: [cover],
    tracklist: (rel.media ?? []).flatMap((m) =>
      (m.tracks ?? []).map((t) => {
        const dur = formatTrackDurationMs(t.length ?? t.recording?.length);
        return `${t.number ? `${t.number}. ` : ""}${t.title ?? ""}${dur ? ` - ${dur}` : ""}`;
      })
    ),
  };
}

async function lookupDiscogsRelease(id: string): Promise<ResolvedAlbumPayload | null> {
  if (!process.env.DISCOGS_TOKEN) return null;
  const headers: Record<string, string> = {
    "User-Agent": DISCOGS_USER_AGENT,
    Accept: "application/json",
    Authorization: `Discogs token=${process.env.DISCOGS_TOKEN}`,
  };
  const relResp = await fetchWithTimeout(
    `https://api.discogs.com/releases/${encodeURIComponent(id)}`,
    { headers }
  );
  if (!relResp.ok) return null;

  const rel = (await relResp.json()) as {
    master_id?: number;
    title: string;
    year?: number;
    country?: string;
    notes?: string;
    genres?: string[];
    styles?: string[];
    artists?: Array<{ name: string }>;
    extraartists?: Array<{ name: string; role?: string }>;
    labels?: Array<{ name: string; catno?: string }>;
    formats?: Array<{ name?: string; descriptions?: string[] }>;
    images?: Array<{ uri: string; type?: string }>;
    tracklist?: Array<{ position?: string; title: string; duration?: string; type_?: string }>;
  };

  let originalYear = rel.year ? String(rel.year) : "";
  const originalLabel = rel.labels?.[0]?.name ?? "";
  if (rel.master_id) {
    try {
      const mResp = await fetchWithTimeout(
        `https://api.discogs.com/masters/${rel.master_id}`,
        { headers }
      );
      if (mResp.ok) {
        const master = (await mResp.json()) as { year?: number };
        if (master.year) originalYear = String(master.year);
      }
    } catch {
      // ignore master error
    }
  }

  const mainArtists = (rel.artists ?? []).map((a) => a.name.replace(/\s*\(\d+\)$/, ""));
  const musicians = (rel.extraartists ?? [])
    .filter((ea) => {
      const role = (ea.role ?? "").toLowerCase();
      return (
        !role.includes("mastered") &&
        !role.includes("lacquer") &&
        !role.includes("engineer") &&
        !role.includes("design") &&
        !role.includes("photography") &&
        !role.includes("artwork") &&
        !role.includes("producer")
      );
    })
    .map((ea) => ea.name.replace(/\s*\(\d+\)$/, ""));

  const coverIllustNames: string[] = [];
  const coverPhotoNames: string[] = [];
  const coverDesignNames: string[] = [];
  const coverDesigners: string[] = [];
  const prodCreditParts: string[] = [];

  for (const ea of rel.extraartists ?? []) {
    const role = (ea.role ?? "").trim();
    const roleLower = role.toLowerCase();
    const person = ea.name.replace(/\s*\(\d+\)$/, "").trim();
    if (!person) continue;

    if (/illustrat|paint|draw|cover art/i.test(roleLower) && !/photo|design/i.test(roleLower)) {
      if (!coverIllustNames.includes(person)) coverIllustNames.push(person);
    }
    if (/photo/i.test(roleLower)) {
      if (!coverPhotoNames.includes(person)) coverPhotoNames.push(person);
    }
    if (/design|art direction|layout|sleeve|typography/i.test(roleLower)) {
      if (!coverDesignNames.includes(person)) coverDesignNames.push(person);
    }
    if (
      roleLower.includes("design") ||
      roleLower.includes("cover") ||
      roleLower.includes("art") ||
      roleLower.includes("paint") ||
      roleLower.includes("photo")
    ) {
      coverDesigners.push(`${role}: ${person}`);
    }
    if (
      /produc|arrang|compos|music by|lyrics|written|orchestr|conduct|mixed|master/i.test(
        roleLower
      )
    ) {
      const entry = `${role}: ${person}`;
      if (!prodCreditParts.includes(entry)) prodCreditParts.push(entry);
    }
  }

  const uniquePersonnel = Array.from(new Set([...mainArtists, ...musicians])).slice(0, 8);
  const primaryImage =
    rel.images?.find((i) => i.type === "primary")?.uri || rel.images?.[0]?.uri || "";
  const formatDesc = (rel.formats ?? [])
    .flatMap((f) => [f.name, ...(f.descriptions ?? [])])
    .filter(Boolean)
    .join(", ");
  const currentYear = rel.year ? String(rel.year) : "";
  const isReissue =
    Boolean(originalYear && currentYear && originalYear !== currentYear) ||
    formatDesc.toLowerCase().includes("reissue");

  return {
    source: "discogs",
    title: rel.title,
    artist: mainArtists.join(" / "),
    genre: [...(rel.genres ?? []), ...(rel.styles ?? [])].slice(0, 3).join(" / "),
    personnel: uniquePersonnel.join(" / "),
    originalLabel,
    originalYear,
    originalRegion: (!isReissue && rel.country) ? rel.country : "JP",
    reissueLabel: isReissue ? rel.labels?.[0]?.name ?? "" : "",
    reissueYear: isReissue ? currentYear : "",
    reissueRegion: isReissue ? rel.country ?? "" : "",
    catalogNumber: rel.labels?.[0]?.catno ?? "",
    format: formatDesc,
    notes: rel.notes ?? formatDesc,
    coverArtCredit: coverDesigners.join("   "),
    coverIllustration: coverIllustNames.slice(0, 3).join(" / "),
    coverPhotography: coverPhotoNames.slice(0, 3).join(" / "),
    coverDesign: coverDesignNames.slice(0, 3).join(" / "),
    productionCredits: prodCreditParts.slice(0, 12).join("; "),
    coverUrl: primaryImage,
    allImages: (rel.images ?? []).map((i) => i.uri),
    tracklist: (rel.tracklist ?? [])
      .filter((t) => t.type_ !== "heading" && Boolean((t.title ?? "").trim()))
      .map((t) => {
        const dur = normalizeTrackDurationStr(t.duration);
        const titlePart = (t.title ?? "").trim();
        const prefix = t.position ? `${t.position.trim()} ` : "";
        return `${prefix}${titlePart}${dur ? ` - ${dur}` : ""}`;
      }),
  };
}

let cachedSpotifyToken: { token: string; expiresAt: number } | null = null;
async function getSpotifyAccessToken(): Promise<string | null> {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  if (cachedSpotifyToken && Date.now() < cachedSpotifyToken.expiresAt - 30000) {
    return cachedSpotifyToken.token;
  }
  const creds = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const resp = await fetchWithTimeout("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${creds}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;
  cachedSpotifyToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  return cachedSpotifyToken.token;
}

async function resolveSpotifyUrl(parsed: URL): Promise<ResolvedAlbumPayload | null> {
  const albumMatch = parsed.pathname.match(/\/album\/([A-Za-z0-9]+)/);
  const playlistMatch = parsed.pathname.match(/\/playlist\/([A-Za-z0-9]+)/);
  const trackMatch = parsed.pathname.match(/\/track\/([A-Za-z0-9]+)/);
  const entityType = albumMatch
    ? "album"
    : playlistMatch
      ? "playlist"
      : trackMatch
        ? "track"
        : null;
  const entityId = albumMatch?.[1] || playlistMatch?.[1] || trackMatch?.[1] || "";

  // 1. Official API if configured
  if (entityType && entityId) {
    const token = await getSpotifyAccessToken();
    if (token && entityType === "album") {
      const sResp = await fetchWithTimeout(`https://api.spotify.com/v1/albums/${entityId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (sResp.ok) {
        const album = (await sResp.json()) as {
          name: string;
          label?: string;
          release_date?: string;
          genres?: string[];
          artists?: Array<{ name: string }>;
          images?: Array<{ url: string; width: number }>;
          tracks?: { items?: Array<{ name: string; track_number: number }> };
        };
        const sorted = [...(album.images ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
        return {
          source: "spotify",
          title: album.name,
          artist: (album.artists ?? []).map((a) => a.name).join(" / "),
          genre: (album.genres ?? []).slice(0, 2).join(" / "),
          personnel: (album.artists ?? []).map((a) => a.name).join(" / "),
          originalLabel: album.label ?? "",
          originalYear: album.release_date ? album.release_date.slice(0, 4) : "",
          originalRegion: "JP",
          reissueLabel: "",
          reissueYear: "",
          reissueRegion: "",
          catalogNumber: "",
          format: "Spotify",
          notes: album.release_date ? `${album.release_date} 发行` : "",
          coverArtCredit: "",
          coverUrl: sorted[0]?.url ?? "",
          allImages: sorted.map((i) => i.url),
          tracklist: (album.tracks?.items ?? []).map((t) => `${t.track_number}. ${t.name}`),
        };
      }
    } else if (token && entityType === "playlist") {
      const pResp = await fetchWithTimeout(`https://api.spotify.com/v1/playlists/${entityId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (pResp.ok) {
        const pl = (await pResp.json()) as {
          name: string;
          description?: string;
          owner?: { display_name?: string };
          images?: Array<{ url: string; width?: number }>;
          tracks?: {
            items?: Array<{
              track?: { name?: string; artists?: Array<{ name?: string }> };
            }>;
          };
        };
        const tracks = (pl.tracks?.items ?? [])
          .map((item, idx) => {
            const name = item.track?.name?.trim();
            if (!name) return "";
            const artists = (item.track?.artists ?? [])
              .map((a) => a.name)
              .filter(Boolean)
              .join(", ");
            return artists ? `${idx + 1}. ${name} — ${artists}` : `${idx + 1}. ${name}`;
          })
          .filter(Boolean);
        return {
          source: "spotify",
          title: pl.name,
          artist: pl.owner?.display_name ?? "Spotify",
          genre: "Playlist",
          personnel: pl.owner?.display_name ?? "Spotify",
          originalLabel: "Spotify Playlist",
          originalYear: "",
          originalRegion: "JP",
          reissueLabel: "",
          reissueYear: "",
          reissueRegion: "",
          catalogNumber: "",
          format: "Spotify 播放列表",
          notes: pl.description?.trim() || `播放列表 · 共 ${tracks.length} 首曲目`,
          coverArtCredit: "",
          coverUrl: pl.images?.[0]?.url ?? "",
          allImages: (pl.images ?? []).map((i) => i.url),
          tracklist: tracks,
        };
      }
    }
  }

  // 2. Public Twitterbot OpenGraph + Spotify Embed JSON (zero API keys needed)
  let title = "";
  let artist = "";
  let year = "";
  let coverUrl = "";
  let description = "";
  let tracks: string[] = [];

  if (entityType && entityId) {
    try {
      const embedResp = await fetchWithTimeout(
        `https://open.spotify.com/embed/${entityType}/${entityId}`,
        { headers: { "User-Agent": BROWSER_UA } }
      );
      if (embedResp.ok) {
        const html = await embedResp.text();
        const nextDataMatch = html.match(
          /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i
        );
        if (nextDataMatch?.[1]) {
          const json = JSON.parse(nextDataMatch[1]) as {
            props?: {
              pageProps?: {
                state?: {
                  data?: {
                    entity?: {
                      name?: string;
                      title?: string;
                      subtitle?: string;
                      artists?: Array<{ name?: string }>;
                      trackList?: Array<{ title?: string; subtitle?: string }>;
                      visualIdentity?: { image?: Array<{ url?: string; maxWidth?: number }> };
                    };
                  };
                };
              };
            };
          };
          const entity = json.props?.pageProps?.state?.data?.entity;
          if (entity) {
            title = entity.title || entity.name || "";
            artist =
              entity.subtitle ||
              (entity.artists ?? []).map((a) => a.name).filter(Boolean).join(" / ");
            tracks = (entity.trackList ?? [])
              .map((t, i) => {
                if (!t.title) return "";
                const sub =
                  entityType === "playlist" && t.subtitle ? ` — ${t.subtitle}` : "";
                return `${i + 1}. ${t.title}${sub}`;
              })
              .filter(Boolean);
            const imgs = [...(entity.visualIdentity?.image ?? [])].sort(
              (a, b) => (b.maxWidth ?? 0) - (a.maxWidth ?? 0)
            );
            coverUrl = imgs[0]?.url ?? "";
          }
        }
      }
    } catch {
      // continue to Twitterbot + oEmbed fallback
    }
  }

  try {
    const botResp = await fetchWithTimeout(parsed.toString(), {
      headers: { "User-Agent": "Twitterbot/1.0" },
    });
    if (botResp.ok) {
      const html = await botResp.text();
      const ogTitle = extractMetaTag(html, "og:title");
      const ogDesc = extractMetaTag(html, "og:description");
      const ogImg = extractMetaTag(html, "og:image");
      const relDate = extractMetaTag(html, "music:release_date");

      if (!title && ogTitle && !ogTitle.startsWith("Spotify - Web Player")) {
        const cleaned = ogTitle
          .replace(/^Listen to\s+/i, "")
          .replace(/\s*\|\s*Spotify$/i, "");
        const bySplit = cleaned.split(/\s*-\s*Album by\s*/i);
        title = bySplit[0]?.trim() || cleaned;
        if (!artist && bySplit[1]) artist = bySplit[1].trim();
      }
      if (ogDesc) {
        description = ogDesc;
        if (!artist && entityType !== "playlist") artist = ogDesc.split("·")[0]?.trim() || "";
        const ym = ogDesc.match(/\b(19\d{2}|20\d{2})\b/);
        if (ym) year = ym[1];
      }
      if (!year && relDate) year = relDate.slice(0, 4);
      if (ogImg && !ogImg.includes("download-page-image")) {
        coverUrl = ogImg;
      }
    }
  } catch {
    // ignore
  }

  if (!title || !coverUrl) {
    try {
      const oeResp = await fetchWithTimeout(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.toString())}`
      );
      if (oeResp.ok) {
        const oe = (await oeResp.json()) as { title?: string; thumbnail_url?: string };
        if (!title && oe.title) title = oe.title;
        if (!coverUrl && oe.thumbnail_url) coverUrl = oe.thumbnail_url;
      }
    } catch {
      // ignore
    }
  }

  if (!title && !coverUrl) return null;

  // Cross-enrich label/genre/1200px cover from iTunes if available (albums/tracks only)
  let label = entityType === "playlist" ? "Spotify Playlist" : "";
  let genre = entityType === "playlist" ? "Playlist" : "";
  if (entityType !== "playlist") {
    const itunesMatch = await enrichFromItunesByTerm(artist, title);
    if (itunesMatch) {
      label = itunesMatch.label || "";
      genre = itunesMatch.genre || "";
      if (!year && itunesMatch.year) year = itunesMatch.year;
      if (itunesMatch.coverUrl) coverUrl = itunesMatch.coverUrl;
      if (tracks.length === 0 && itunesMatch.tracklist?.length) {
        tracks = itunesMatch.tracklist;
      }
    }
  }

  return {
    source: "spotify",
    title,
    artist,
    genre,
    personnel: artist,
    originalLabel: label,
    originalYear: year,
    originalRegion: "JP",
    reissueLabel: "",
    reissueYear: "",
    reissueRegion: "",
    catalogNumber: "",
    format: entityType === "playlist" ? "Spotify 播放列表" : "Spotify",
    notes: description,
    coverArtCredit: "",
    coverUrl,
    allImages: coverUrl ? [coverUrl] : [],
    tracklist: tracks,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  // SQLite database, auth, media upload, and admin console APIs
  registerDatabaseApi(app);

  const resolveAiConfig = () => {
    const apiKey =
      process.env.AI_API_KEY?.trim() || process.env.DEEPSEEK_API_KEY?.trim() || "";
    const rawBase =
      process.env.AI_BASE_URL?.trim() ||
      process.env.DEEPSEEK_BASE_URL?.trim() ||
      "https://api.deepseek.com";
    const model =
      process.env.AI_MODEL?.trim() || process.env.DEEPSEEK_MODEL?.trim() || "deepseek-chat";
    return { apiKey, rawBase, model };
  };

  app.get("/api/health", (_req: Request, res: Response) => {
    const aiCfg = resolveAiConfig();
    res.json({
      ok: true,
      capabilities: {
        discogsToken: Boolean(process.env.DISCOGS_TOKEN),
        spotifyApi: Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET),
        deepseekAi: Boolean(aiCfg.apiKey),
        aiModel: aiCfg.apiKey ? aiCfg.model : "",
      },
    });
  });

  // Normalize title/artist strings for database match verification
  const normalizeMusicKey = (input: string): string =>
    input
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\(\[\{（【][^\)\]\}）】]*(?:remaster|deluxe|anniversary|edition|bonus|live|mono|stereo|reissue|explicit|expanded)[^\)\]\}）】]*[\)\]\}）】]/gi, " ")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();

  const splitArtistCandidates = (raw: string): string[] =>
    raw
      .split(/[/、,;&\n]+/)
      .map((part) => part.replace(/\([^)]*\)|（[^）]*）/g, "").trim())
      .filter((part) => part.length >= 2)
      .slice(0, 6);

  const scoreAlbumMatch = (opts: {
    candTitle?: string;
    candArtist?: string;
    candCatno?: string;
    queryTitle: string;
    queryArtists: string[];
    queryCatno: string;
  }): number => {
    const qTitle = normalizeMusicKey(opts.queryTitle);
    const cTitle = normalizeMusicKey(opts.candTitle ?? "");
    if (!qTitle || !cTitle) return -1;

    let score = 0;
    if (cTitle === qTitle) {
      score += 100;
    } else if (cTitle.includes(qTitle) || qTitle.includes(cTitle)) {
      const minLen = Math.min(cTitle.length, qTitle.length);
      if (minLen < 2) return -1;
      score += 68;
    } else {
      const qTokens = new Set(qTitle.split(" ").filter((t) => t.length >= 2));
      const cTokens = new Set(cTitle.split(" ").filter((t) => t.length >= 2));
      if (qTokens.size === 0 || cTokens.size === 0) return -1;
      let overlap = 0;
      for (const tok of qTokens) {
        if (cTokens.has(tok)) overlap++;
      }
      const ratio = overlap / Math.max(qTokens.size, cTokens.size);
      if (ratio < 0.5) return -1;
      score += Math.round(ratio * 60);
    }

    const qCatno = opts.queryCatno.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    const cCatno = (opts.candCatno ?? "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    if (qCatno && cCatno) {
      if (qCatno === cCatno) score += 90;
      else if (cCatno.includes(qCatno) || qCatno.includes(cCatno)) score += 50;
    }

    if (opts.queryArtists.length > 0 && opts.candArtist) {
      const cArtistNorm = normalizeMusicKey(opts.candArtist);
      let artistMatched = false;
      for (const qa of opts.queryArtists) {
        const qaNorm = normalizeMusicKey(qa);
        if (!qaNorm) continue;
        if (cArtistNorm === qaNorm || cArtistNorm.includes(qaNorm) || qaNorm.includes(cArtistNorm)) {
          artistMatched = true;
          break;
        }
      }
      score += artistMatched ? 40 : -35;
    }

    return score;
  };

  interface GroundedDatabaseResult {
    matchedSources: string[];
    verifiedTitle: string;
    verifiedArtist: string;
    verifiedGenre: string;
    verifiedOriginalLabel: string;
    verifiedOriginalYear: string;
    verifiedRegion: string;
    verifiedReissueLabel: string;
    verifiedReissueYear: string;
    verifiedCatno: string;
    verifiedFormat: string;
    verifiedNotes: string;
    verifiedCoverCredit: string;
    verifiedCoverIllustration: string;
    verifiedCoverPhotography: string;
    verifiedCoverDesign: string;
    verifiedProductionCredits: string;
    verifiedWikipediaExtract: string;
    verifiedTracklist: string[];
    tracklistSource: string;
  }

  const groundAlbumFromDatabases = async (params: {
    title: string;
    personnel: string;
    originalLabel: string;
    originalYear: string;
    catalogNumber: string;
    cardFormat: "LP 黑胶唱片" | "CD";
    cdTrackDisplayMode: "sequential" | "by-disc";
  }): Promise<GroundedDatabaseResult> => {
    const queryArtists = splitArtistCandidates(params.personnel);
    const primaryArtist = queryArtists[0] ?? "";
    const cleanTitle = params.title.trim();
    const cleanCatno = params.catalogNumber.trim();
    const searchTerm = [primaryArtist, cleanTitle].filter(Boolean).join(" ").trim();

    const escLucene = (s: string) => s.replace(/(["\\])/g, "\\$1");

    const lookupMusicBrainzGrounded = async (): Promise<{
      source: string;
      payload: ResolvedAlbumPayload;
      hasVinylSides: boolean;
      isMultiDisc: boolean;
      catnoMatched: boolean;
    } | null> => {
      try {
        const clauses: string[] = [];
        if (cleanCatno) {
          clauses.push(`catno:"${escLucene(cleanCatno)}"`);
        }
        const releaseClause = primaryArtist
          ? `(release:"${escLucene(cleanTitle)}" AND artist:"${escLucene(primaryArtist)}")`
          : `release:"${escLucene(cleanTitle)}"`;
        clauses.push(releaseClause);

        const mbQuery = clauses.join(" OR ");
        const searchResp = await fetchWithTimeout(
          `https://musicbrainz.org/ws/2/release/?query=${encodeURIComponent(mbQuery)}&fmt=json&limit=8`,
          {
            headers: {
              "User-Agent": MUSICBRAINZ_USER_AGENT,
              Accept: "application/json",
            },
          },
          5500
        );
        if (!searchResp.ok) return null;
        const searchData = (await searchResp.json()) as {
          releases?: Array<{
            id: string;
            title?: string;
            date?: string;
            country?: string;
            "artist-credit"?: Array<{ name?: string; artist?: { name?: string } }>;
            "label-info"?: Array<{ "catalog-number"?: string; label?: { name?: string } }>;
            media?: Array<{ format?: string; "track-count"?: number }>;
          }>;
        };
        const releases = searchData.releases ?? [];
        let bestId = "";
        let bestScore = -1;
        let bestCatnoMatch = false;

        for (const rel of releases) {
          const candArtist = (rel["artist-credit"] ?? [])
            .map((a) => a.name || a.artist?.name || "")
            .filter(Boolean)
            .join(" / ");
          const candCatno = (rel["label-info"] ?? [])
            .map((l) => l["catalog-number"] ?? "")
            .filter(Boolean)
            .join(" ");
          let s = scoreAlbumMatch({
            candTitle: rel.title,
            candArtist,
            candCatno,
            queryTitle: cleanTitle,
            queryArtists,
            queryCatno: cleanCatno,
          });
          if (s < 55) continue;

          const mediaFormats = (rel.media ?? []).map((m) => (m.format ?? "").toLowerCase()).join(" ");
          if (params.cardFormat === "LP 黑胶唱片" && mediaFormats.includes("vinyl")) s += 15;
          if (params.cardFormat === "CD" && mediaFormats.includes("cd")) s += 15;
          const trackSum = (rel.media ?? []).reduce((sum, m) => sum + (m["track-count"] ?? 0), 0);
          if (trackSum > 0) s += 10;

          if (s > bestScore) {
            bestScore = s;
            bestId = rel.id;
            bestCatnoMatch = Boolean(
              cleanCatno &&
                candCatno &&
                candCatno.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() ===
                  cleanCatno.replace(/[^a-zA-Z0-9]/g, "").toLowerCase()
            );
          }
        }

        if (!bestId) return null;

        const detailResp = await fetchWithTimeout(
          `https://musicbrainz.org/ws/2/release/${encodeURIComponent(
            bestId
          )}?inc=artists+labels+recordings+artist-credits+release-groups+tags&fmt=json`,
          {
            headers: {
              "User-Agent": MUSICBRAINZ_USER_AGENT,
              Accept: "application/json",
            },
          },
          5500
        );
        if (!detailResp.ok) return null;

        const rel = (await detailResp.json()) as {
          id: string;
          title?: string;
          date?: string;
          country?: string;
          "artist-credit"?: Array<{ name?: string; artist?: { name?: string } }>;
          "label-info"?: Array<{ "catalog-number"?: string; label?: { name?: string } }>;
          "release-group"?: {
            "first-release-date"?: string;
            tags?: Array<{ name?: string; count?: number }>;
          };
          tags?: Array<{ name?: string; count?: number }>;
          media?: Array<{
            position?: number;
            format?: string;
            tracks?: Array<{
              title?: string;
              number?: string;
              length?: number;
              recording?: { length?: number };
            }>;
          }>;
        };

        const media = rel.media ?? [];
        const isMultiDisc = media.length > 1;
        const allNumbers = media.flatMap((m) => (m.tracks ?? []).map((t) => t.number ?? ""));
        const hasVinylSides = allNumbers.some((n) => /^[A-Z]\d+/i.test(n.trim()));

        const formattedTracklist: string[] = [];
        if (params.cardFormat === "CD" && isMultiDisc) {
          media.forEach((m, idx) => {
            const discNo = m.position || idx + 1;
            formattedTracklist.push(`Disc ${discNo}`);
            (m.tracks ?? []).forEach((t, tIdx) => {
              const titleText = (t.title ?? "").trim();
              if (!titleText) return;
              const num = (t.number ?? "").trim() || String(tIdx + 1);
              const dur = formatTrackDurationMs(t.length ?? t.recording?.length);
              formattedTracklist.push(`${num}. ${titleText}${dur ? ` - ${dur}` : ""}`);
            });
          });
        } else {
          media.forEach((m) => {
            (m.tracks ?? []).forEach((t, tIdx) => {
              const titleText = (t.title ?? "").trim();
              if (!titleText) return;
              const num = (t.number ?? "").trim() || String(tIdx + 1);
              const dur = formatTrackDurationMs(t.length ?? t.recording?.length);
              formattedTracklist.push(`${num}. ${titleText}${dur ? ` - ${dur}` : ""}`);
            });
          });
        }

        const artist = (rel["artist-credit"] ?? [])
          .map((ac) => ac.name || ac.artist?.name || "")
          .filter(Boolean)
          .join(" / ");
        const firstYear = rel["release-group"]?.["first-release-date"]?.slice(0, 4) ?? "";
        const relYear = rel.date?.slice(0, 4) ?? "";
        const labelName = rel["label-info"]?.[0]?.label?.name ?? "";
        const catno = rel["label-info"]?.[0]?.["catalog-number"] ?? "";
        const isReissue = Boolean(firstYear && relYear && firstYear !== relYear);
        const format = media.map((m) => m.format).filter(Boolean).join(", ");
        const topTags = [...(rel["release-group"]?.tags ?? []), ...(rel.tags ?? [])]
          .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
          .map((t) => t.name ?? "")
          .filter(Boolean);
        const genreStr = Array.from(new Set(topTags)).slice(0, 3).join(" / ");

        return {
          source: "MusicBrainz",
          hasVinylSides,
          isMultiDisc,
          catnoMatched: bestCatnoMatch,
          payload: {
            source: "musicbrainz",
            title: rel.title ?? "",
            artist,
            genre: genreStr,
            personnel: artist,
            originalLabel: labelName,
            originalYear: firstYear || relYear,
            originalRegion: rel.country ?? "",
            reissueLabel: isReissue ? labelName : "",
            reissueYear: isReissue ? relYear : "",
            reissueRegion: isReissue ? rel.country ?? "" : "",
            catalogNumber: catno,
            format,
            notes: format ? `发行媒介：${format}` : "",
            coverArtCredit: "",
            coverUrl: "",
            allImages: [],
            tracklist: formattedTracklist,
          },
        };
      } catch {
        return null;
      }
    };

    // Split bilingual titles such as "ヴァージナル -VIRGINAL-" into cleaner individual search phrases
    const titleVariants = Array.from(
      new Set(
        [
          cleanTitle,
          ...cleanTitle
            .split(/\s*[-–—/|／]\s*|\s*[（(][^）)]+[）)]\s*/)
            .map((s) => s.trim())
            .filter((s) => s.length >= 2),
        ].filter(Boolean)
      )
    ).slice(0, 3);

    const lookupItunesGrounded = async (): Promise<{
      source: string;
      payload: ResolvedAlbumPayload;
    } | null> => {
      try {
        for (const tv of titleVariants) {
          const term = [primaryArtist, tv].filter(Boolean).join(" ").trim();
          if (!term) continue;
          const resp = await fetchWithTimeout(
            `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=album&limit=8`,
            {},
            4500
          );
          if (!resp.ok) continue;
          const data = (await resp.json()) as {
            results?: Array<{
              collectionId?: number;
              collectionName?: string;
              artistName?: string;
              trackCount?: number;
            }>;
          };
          let bestId = "";
          let bestScore = -1;
          for (const item of data.results ?? []) {
            const s = scoreAlbumMatch({
              candTitle: item.collectionName,
              candArtist: item.artistName,
              queryTitle: cleanTitle,
              queryArtists,
              queryCatno: "",
            });
            if (s >= 60 && item.collectionId && s > bestScore) {
              bestScore = s;
              bestId = String(item.collectionId);
            }
          }
          if (bestId) {
            const payload = await lookupItunesAlbum(bestId);
            if (payload && payload.tracklist.length > 0) {
              return { source: "Apple Music", payload };
            }
          }
        }
        return null;
      } catch {
        return null;
      }
    };

    const lookupDeezerGrounded = async (): Promise<{
      source: string;
      payload: ResolvedAlbumPayload;
    } | null> => {
      try {
        for (const tv of titleVariants) {
          const term = [primaryArtist, tv].filter(Boolean).join(" ").trim();
          if (!term) continue;
          const resp = await fetchWithTimeout(
            `https://api.deezer.com/search/album?q=${encodeURIComponent(term)}&limit=8`,
            {},
            4500
          );
          if (!resp.ok) continue;
          const data = (await resp.json()) as {
            data?: Array<{
              id?: number;
              title?: string;
              artist?: { name?: string };
            }>;
          };
          let bestId = "";
          let bestScore = -1;
          for (const item of data.data ?? []) {
            const s = scoreAlbumMatch({
              candTitle: item.title,
              candArtist: item.artist?.name,
              queryTitle: cleanTitle,
              queryArtists,
              queryCatno: "",
            });
            if (s >= 60 && item.id && s > bestScore) {
              bestScore = s;
              bestId = String(item.id);
            }
          }
          if (bestId) {
            const payload = await lookupDeezerAlbum(bestId);
            if (payload && payload.tracklist.length > 0) {
              return { source: "Deezer", payload };
            }
          }
        }
        return null;
      } catch {
        return null;
      }
    };

    const lookupDiscogsGrounded = async (): Promise<{
      source: string;
      payload: ResolvedAlbumPayload;
      hasVinylSides: boolean;
      catnoMatched: boolean;
    } | null> => {
      if (!process.env.DISCOGS_TOKEN) return null;
      try {
        const searchDiscogs = async (qs: URLSearchParams) => {
          const resp = await fetchWithTimeout(
            `https://api.discogs.com/database/search?${qs.toString()}`,
            {
              headers: {
                "User-Agent": DISCOGS_USER_AGENT,
                Accept: "application/json",
                Authorization: `Discogs token=${process.env.DISCOGS_TOKEN}`,
              },
            },
            5000
          );
          if (!resp.ok) return [];
          const data = (await resp.json()) as {
            results?: Array<{
              id?: number;
              title?: string;
              catno?: string;
              format?: string[];
            }>;
          };
          return data.results ?? [];
        };

        // 1) If catalog number is present, query by catno first (avoids bilingual artist/title mismatch)
        let candidates: Array<{
          id?: number;
          title?: string;
          catno?: string;
          format?: string[];
        }> = [];
        if (cleanCatno) {
          const catQs = new URLSearchParams({ type: "release", catno: cleanCatno, per_page: "8" });
          candidates = await searchDiscogs(catQs);
        }

        const pickBestDiscogsId = (
          items: Array<{ id?: number; title?: string; catno?: string; format?: string[] }>
        ): string => {
          let bestId = "";
          let bestScore = -1;
          for (const item of items) {
            const fullTitle = item.title ?? "";
            const splitIdx = fullTitle.indexOf(" - ");
            const candArtist = splitIdx > -1 ? fullTitle.slice(0, splitIdx) : "";
            const candTitle = splitIdx > -1 ? fullTitle.slice(splitIdx + 3) : fullTitle;
            let s = scoreAlbumMatch({
              candTitle,
              candArtist,
              candCatno: item.catno,
              queryTitle: cleanTitle,
              queryArtists,
              queryCatno: cleanCatno,
            });
            if (s < 55) continue;
            const fmts = (item.format ?? []).join(" ").toLowerCase();
            if (params.cardFormat === "LP 黑胶唱片" && fmts.includes("vinyl")) s += 15;
            if (params.cardFormat === "CD" && fmts.includes("cd")) s += 15;
            if (item.id && s > bestScore) {
              bestScore = s;
              bestId = String(item.id);
            }
          }
          return bestId;
        };

        let bestId = pickBestDiscogsId(candidates);

        // 2) Fallback: search by title variants + optional artist
        if (!bestId) {
          for (const tv of titleVariants) {
            const qs = new URLSearchParams({ type: "release", release_title: tv, per_page: "6" });
            if (primaryArtist) qs.set("artist", primaryArtist);
            const items = await searchDiscogs(qs);
            bestId = pickBestDiscogsId(items);
            if (bestId) break;
          }
        }

        if (!bestId) return null;
        const payload = await lookupDiscogsRelease(bestId);
        if (!payload) return null;
        const hasVinylSides = payload.tracklist.some((t) => /^[A-Z]\d+\s/i.test(t.trim()));
        const catnoMatched = Boolean(
          cleanCatno &&
            payload.catalogNumber &&
            payload.catalogNumber.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() ===
              cleanCatno.replace(/[^a-zA-Z0-9]/g, "").toLowerCase()
        );
        return { source: "Discogs", payload, hasVinylSides, catnoMatched };
      } catch {
        return null;
      }
    };

    const lookupWikipediaGrounded = async (): Promise<{
      source: string;
      extract: string;
    } | null> => {
      const hasKana = /[\u3040-\u30FF]/.test(`${cleanTitle} ${primaryArtist}`);
      const hasCjk = /[\u4E00-\u9FFF]/.test(`${cleanTitle} ${primaryArtist}`);
      const langs = hasKana
        ? ["ja", "en", "zh"]
        : hasCjk
          ? ["zh", "ja", "en"]
          : ["en", "ja", "zh"];

      const queryVariants = Array.from(
        new Set(
          [
            [primaryArtist, titleVariants[1] || cleanTitle].filter(Boolean).join(" ").trim(),
            [primaryArtist, cleanTitle].filter(Boolean).join(" ").trim(),
            primaryArtist ? `${cleanTitle} ${primaryArtist} album` : "",
          ].filter(Boolean)
        )
      ).slice(0, 2);

      const searchOneLang = async (
        lang: string
      ): Promise<{ source: string; extract: string; score: number } | null> => {
        for (const q of queryVariants) {
          try {
            const searchResp = await fetchWithTimeout(
              `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
                q
              )}&srlimit=5&format=json&origin=*`,
              { headers: { "User-Agent": MUSICBRAINZ_USER_AGENT, Accept: "application/json" } },
              3800
            );
            if (!searchResp.ok) continue;
            const sData = (await searchResp.json()) as {
              query?: {
                search?: Array<{ pageid: number; title: string; snippet?: string }>;
              };
            };
            const hits = sData.query?.search ?? [];
            let bestHit: { pageid: number; title: string; score: number } | null = null;
            for (const hit of hits) {
              const snippetClean = (hit.snippet ?? "").replace(/<[^>]+>/g, " ");
              const combined = normalizeMusicKey(`${hit.title} ${snippetClean}`);
              const hitTitleNorm = normalizeMusicKey(hit.title);
              let titleMatch = false;
              for (const tv of titleVariants) {
                const tvNorm = normalizeMusicKey(tv);
                if (tvNorm.length >= 2 && (hitTitleNorm.includes(tvNorm) || combined.includes(tvNorm))) {
                  titleMatch = true;
                  break;
                }
              }
              if (!titleMatch) continue;

              const artistHit = queryArtists.some((qa) => {
                const qaNorm = normalizeMusicKey(qa);
                return qaNorm.length >= 2 && combined.includes(qaNorm);
              });
              const albumHint = /album|アルバム|专辑|專輯|レコード|シングル|スタジオ/i.test(
                `${hit.title} ${snippetClean}`
              );
              if (!artistHit && !albumHint) continue;

              let score = 50;
              if (artistHit) score += 45;
              if (albumHint) score += 20;
              if (lang === "ja" && hasKana) score += 10;
              if (!bestHit || score > bestHit.score) {
                bestHit = { pageid: hit.pageid, title: hit.title, score };
              }
            }

            if (!bestHit) continue;
            const extResp = await fetchWithTimeout(
              `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=false&explaintext=true&exchars=2400&pageids=${bestHit.pageid}&format=json&origin=*`,
              { headers: { "User-Agent": MUSICBRAINZ_USER_AGENT, Accept: "application/json" } },
              3800
            );
            if (!extResp.ok) continue;
            const extData = (await extResp.json()) as {
              query?: { pages?: Record<string, { title?: string; extract?: string }> };
            };
            const page = extData.query?.pages?.[String(bestHit.pageid)];
            const extract = (page?.extract ?? "").trim();
            if (!extract) continue;

            const extNorm = normalizeMusicKey(extract);
            const verifiedArtistInBody =
              queryArtists.length === 0 ||
              queryArtists.some((qa) => {
                const qaNorm = normalizeMusicKey(qa);
                return qaNorm.length >= 2 && extNorm.includes(qaNorm);
              });
            const verifiedMusicBody =
              /album|アルバム|专辑|專輯|収録曲|オリコン|oricon|billboard|トラック|ディスコグラフィ|single|studio/i.test(
                extract
              );
            if (!verifiedArtistInBody && !verifiedMusicBody) continue;

            return {
              source: `Wikipedia (${lang.toUpperCase()})`,
              extract: `条目：《${page?.title ?? bestHit.title}》\n${extract.slice(0, 2200)}`,
              score: bestHit.score,
            };
          } catch {
            // continue to next query variant
          }
        }
        return null;
      };

      const settled = await Promise.allSettled(langs.slice(0, 2).map((l) => searchOneLang(l)));
      const valid = settled
        .map((r) => (r.status === "fulfilled" ? r.value : null))
        .filter((v): v is { source: string; extract: string; score: number } => Boolean(v))
        .sort((a, b) => b.score - a.score);

      if (valid[0]) {
        return { source: valid[0].source, extract: valid[0].extract };
      }
      if (langs[2]) {
        const third = await searchOneLang(langs[2]);
        if (third) return { source: third.source, extract: third.extract };
      }
      return null;
    };

    const [mbRes, itunesRes, deezerRes, discogsRes, wikiRes] = await Promise.allSettled([
      lookupMusicBrainzGrounded(),
      lookupItunesGrounded(),
      lookupDeezerGrounded(),
      lookupDiscogsGrounded(),
      lookupWikipediaGrounded(),
    ]);

    const mb = mbRes.status === "fulfilled" ? mbRes.value : null;
    const itunes = itunesRes.status === "fulfilled" ? itunesRes.value : null;
    const deezer = deezerRes.status === "fulfilled" ? deezerRes.value : null;
    const discogs = discogsRes.status === "fulfilled" ? discogsRes.value : null;
    const wiki = wikiRes.status === "fulfilled" ? wikiRes.value : null;

    const matchedSources = [
      discogs?.source,
      mb?.source,
      itunes?.source,
      deezer?.source,
      wiki?.source,
    ].filter((s): s is string => Boolean(s));

    const orderedPayloads = [discogs?.payload, mb?.payload, itunes?.payload, deezer?.payload].filter(
      (p): p is ResolvedAlbumPayload => Boolean(p)
    );

    const pickFirst = (getter: (p: ResolvedAlbumPayload) => string): string => {
      for (const p of orderedPayloads) {
        const v = getter(p).trim();
        if (v) return v;
      }
      return "";
    };

    // Choose the highest-fidelity verified tracklist matching the card format
    let verifiedTracklist: string[] = [];
    let tracklistSource = "";

    const trackCandidates: Array<{ source: string; list: string[]; priority: number }> = [];
    if (discogs?.payload.tracklist.length) {
      let pri = 60;
      if (discogs.catnoMatched) pri += 30;
      if (params.cardFormat === "LP 黑胶唱片" && discogs.hasVinylSides) pri += 25;
      trackCandidates.push({
        source: "Discogs",
        list: discogs.payload.tracklist,
        priority: pri,
      });
    }
    if (mb?.payload.tracklist.length) {
      let pri = 55;
      if (mb.catnoMatched) pri += 28;
      if (params.cardFormat === "LP 黑胶唱片" && mb.hasVinylSides) pri += 25;
      if (params.cardFormat === "CD" && mb.isMultiDisc) pri += 20;
      trackCandidates.push({
        source: "MusicBrainz",
        list: mb.payload.tracklist,
        priority: pri,
      });
    }
    if (itunes?.payload.tracklist.length) {
      trackCandidates.push({
        source: "Apple Music",
        list: itunes.payload.tracklist,
        priority: 50,
      });
    }
    if (deezer?.payload.tracklist.length) {
      trackCandidates.push({
        source: "Deezer",
        list: deezer.payload.tracklist,
        priority: 45,
      });
    }

    trackCandidates.sort((a, b) => b.priority - a.priority);
    if (trackCandidates[0]) {
      const primaryList = [...trackCandidates[0].list];
      tracklistSource = trackCandidates[0].source;

      // Cross-fill missing track durations (e.g. Discogs vinyl listing without durations + Apple Music/MB/Deezer with durations)
      const splitTrackDur = (line: string) => {
        const m = line.match(/^(.*?)\s*-\s*(\d{1,2}:\d{2}(?::\d{2})?)$/);
        if (m) {
          const normDur = normalizeTrackDurationStr(m[2]);
          if (normDur) return { base: m[1].trim(), dur: normDur };
        }
        return { base: line.trim(), dur: "" };
      };
      const stripTrackNumForMatch = (base: string) =>
        normalizeMusicKey(
          base.replace(/^(?:[A-F]\d+\s*[-:.]?\s*|\d{1,3}\s*[-:.]\s*|\d{1,3}\s+)/i, "")
        );

      const fallbackPool = trackCandidates.slice(1);
      if (fallbackPool.length > 0) {
        const titleDurMap = new Map<string, string>();
        for (const cand of fallbackPool) {
          for (const line of cand.list) {
            if (/^Disc\s+\d+$/i.test(line.trim())) continue;
            const { base, dur } = splitTrackDur(line);
            if (!dur) continue;
            const key = stripTrackNumForMatch(base);
            if (key && !titleDurMap.has(key)) {
              titleDurMap.set(key, dur);
            }
          }
        }

        const primaryNonHeaders = primaryList.filter((l) => !/^Disc\s+\d+$/i.test(l.trim()));
        const sameCountCandidate = fallbackPool.find((cand) => {
          const nonHeaders = cand.list.filter((l) => !/^Disc\s+\d+$/i.test(l.trim()));
          return (
            nonHeaders.length === primaryNonHeaders.length &&
            nonHeaders.some((l) => Boolean(splitTrackDur(l).dur))
          );
        });
        const sameCountNonHeaders = sameCountCandidate
          ? sameCountCandidate.list.filter((l) => !/^Disc\s+\d+$/i.test(l.trim()))
          : [];

        let nonHeaderIdx = 0;
        verifiedTracklist = primaryList.map((line) => {
          const trimmed = line.trim();
          if (/^Disc\s+\d+$/i.test(trimmed)) return trimmed;
          const curIdx = nonHeaderIdx++;
          const { base, dur } = splitTrackDur(trimmed);
          if (dur) return `${base} - ${dur}`;
          const key = stripTrackNumForMatch(base);
          let matchedDur = key ? titleDurMap.get(key) ?? "" : "";
          if (!matchedDur && sameCountNonHeaders[curIdx]) {
            matchedDur = splitTrackDur(sameCountNonHeaders[curIdx]).dur;
          }
          return matchedDur ? `${base} - ${matchedDur}` : trimmed;
        });
      } else {
        verifiedTracklist = primaryList;
      }
    }

    return {
      matchedSources,
      verifiedTitle: pickFirst((p) => p.title),
      verifiedArtist: pickFirst((p) => p.artist),
      verifiedGenre: pickFirst((p) => p.genre),
      verifiedOriginalLabel: pickFirst((p) => p.originalLabel),
      verifiedOriginalYear: pickFirst((p) => p.originalYear),
      verifiedRegion: pickFirst((p) => p.originalRegion),
      verifiedReissueLabel: pickFirst((p) => p.reissueLabel),
      verifiedReissueYear: pickFirst((p) => p.reissueYear),
      verifiedCatno: pickFirst((p) => p.catalogNumber),
      verifiedFormat: pickFirst((p) => p.format),
      verifiedNotes: pickFirst((p) => p.notes),
      verifiedCoverCredit: pickFirst((p) => p.coverArtCredit),
      verifiedCoverIllustration: pickFirst((p) => p.coverIllustration ?? ""),
      verifiedCoverPhotography: pickFirst((p) => p.coverPhotography ?? ""),
      verifiedCoverDesign: pickFirst((p) => p.coverDesign ?? ""),
      verifiedProductionCredits: pickFirst((p) => p.productionCredits ?? ""),
      verifiedWikipediaExtract: wiki?.extract ?? "",
      verifiedTracklist,
      tracklistSource,
    };
  };

  // AI autofill for sleeve-note editorial fields (grounded in real music databases; supports DeepSeek and OpenAI-compatible relays)
  app.post("/api/ai-autofill", async (req: Request, res: Response) => {
    const { apiKey, rawBase, model } = resolveAiConfig();
    if (!apiKey) {
      res.status(503).json({
        error:
          "服务端尚未配置 AI_API_KEY（或 DEEPSEEK_API_KEY），请先在服务器 .env 中填入 API Key 并重启服务。",
      });
      return;
    }

    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<
      string,
      unknown
    >;
    const cleanStr = (val: unknown, maxLen = 200): string =>
      typeof val === "string" ? val.trim().slice(0, maxLen) : "";

    const title = cleanStr(body.title, 200);
    if (!title) {
      res.status(400).json({ error: "请先填写专辑名称后再使用 AI 一键填写。" });
      return;
    }

    const genre = cleanStr(body.genre, 120);
    const personnel = cleanStr(body.personnel, 300);
    const originalLabel = cleanStr(body.originalLabel, 120);
    const originalYear = cleanStr(body.originalYear, 40);
    const originalRegion = cleanStr(body.originalRegion, 60);
    const reissueLabel = cleanStr(body.reissueLabel, 120);
    const reissueYear = cleanStr(body.reissueYear, 40);
    const reissueRegion = cleanStr(body.reissueRegion, 60);
    const catalogNumber = cleanStr(body.catalogNumber, 100);
    const stripCreditPlaceholder = (v: string) =>
      v === "摄影师" || v === "设计师" ? "" : v;
    const inputCoverIllustration = stripCreditPlaceholder(cleanStr(body.coverIllustration, 140));
    const inputCoverPhotography = stripCreditPlaceholder(cleanStr(body.coverPhotography, 140));
    const inputCoverDesign = stripCreditPlaceholder(cleanStr(body.coverDesign, 140));
    const cardFormat: "LP 黑胶唱片" | "CD" = body.cardFormat === "cd" ? "CD" : "LP 黑胶唱片";
    const cdTrackDisplayMode: "sequential" | "by-disc" =
      body.cdTrackDisplayMode === "by-disc" ? "by-disc" : "sequential";
    const useVision = body.useVision !== false;
    const rawCoverUrl =
      useVision && typeof body.coverUrl === "string"
        ? body.coverUrl.trim().slice(0, 3_200_000)
        : "";

    let apiBase = rawBase.replace(/\/chat\/completions\/?$/i, "").replace(/\/+$/, "");
    let apiOrigin = "";
    try {
      const parsedBase = new URL(apiBase);
      if (parsedBase.protocol !== "https:" || isPrivateOrDisallowedHost(parsedBase.hostname)) {
        res.status(500).json({ error: "服务端 AI_BASE_URL / DEEPSEEK_BASE_URL 配置无效。" });
        return;
      }
      apiOrigin = parsedBase.origin;
      // OpenAI-compatible third-party relays (e.g. One-API / New-API / hikariapi.xyz) expect /v1 prefix
      if (
        parsedBase.hostname.toLowerCase() !== "api.deepseek.com" &&
        (parsedBase.pathname === "" || parsedBase.pathname === "/")
      ) {
        parsedBase.pathname = "/v1";
      }
      apiBase = parsedBase.toString().replace(/\/+$/, "");
    } catch {
      res.status(500).json({ error: "服务端 AI_BASE_URL / DEEPSEEK_BASE_URL 格式无效。" });
      return;
    }

    // Step 1: Retrieve verified release metadata & tracklist from MusicBrainz / Apple Music / Deezer / Discogs
    const grounded = await groundAlbumFromDatabases({
      title,
      personnel,
      originalLabel,
      originalYear,
      catalogNumber,
      cardFormat,
      cdTrackDisplayMode,
    });

    // Step 2: If configured model supports vision, safely prepare cover image data URI for accurate coverArtNote
    const supportsVisionModel =
      /^(?:gpt-(?:4|5|6)|o[134]|claude-|gemini-|qwen.*vl|grok-.*vision|glm-.*v)/i.test(model) &&
      !/^gpt-4-(?:0314|0613|32k)/i.test(model);

    let coverDataUrl = "";
    if (supportsVisionModel && rawCoverUrl) {
      if (/^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(rawCoverUrl)) {
        coverDataUrl = rawCoverUrl;
      } else if (/^https:\/\//i.test(rawCoverUrl)) {
        try {
          const parsedCover = new URL(rawCoverUrl);
          if (!isPrivateOrDisallowedHost(parsedCover.hostname)) {
            const imgResp = await fetchWithTimeout(
              parsedCover.toString(),
              { headers: { "User-Agent": BROWSER_UA, Accept: "image/*" } },
              4500
            );
            const cType = imgResp.headers.get("content-type")?.split(";")[0]?.trim() || "";
            if (imgResp.ok && /^image\/(?:png|jpeg|jpg|webp)$/i.test(cType)) {
              const buf = Buffer.from(await imgResp.arrayBuffer());
              if (buf.length > 0 && buf.length <= 2_500_000) {
                coverDataUrl = `data:${cType};base64,${buf.toString("base64")}`;
              }
            }
          }
        } catch {
          // ignore cover fetch failure; proceed with text-only grounding
        }
      }
    }

    const userLines = [
      `专辑名称：${title}`,
      personnel ? `歌手 / 艺人 / 演奏阵容：${personnel}` : "",
      `卡片制式：${cardFormat}`,
      genre ? `流派/风格：${genre}` : "",
      originalLabel || originalYear || originalRegion
        ? `首版信息：${[originalLabel, originalYear, originalRegion].filter(Boolean).join(" / ")}`
        : "",
      reissueLabel || reissueYear || reissueRegion
        ? `再版信息：${[reissueLabel, reissueYear, reissueRegion].filter(Boolean).join(" / ")}`
        : "",
      catalogNumber ? `唱片编号：${catalogNumber}` : "",
      inputCoverIllustration ? `用户已填封面绘画：${inputCoverIllustration}` : "",
      inputCoverPhotography ? `用户已填封面摄影：${inputCoverPhotography}` : "",
      inputCoverDesign ? `用户已填封面平面设计：${inputCoverDesign}` : "",
      cardFormat === "CD" && cdTrackDisplayMode === "by-disc"
        ? "CD 曲目排版：按 Disc 分碟"
        : "",
    ].filter(Boolean);

    const hasKnownCoverCredits = Boolean(
      inputCoverIllustration ||
        inputCoverPhotography ||
        inputCoverDesign ||
        grounded.verifiedCoverIllustration ||
        grounded.verifiedCoverPhotography ||
        grounded.verifiedCoverDesign ||
        grounded.verifiedCoverCredit
    );

    const dbLines = [
      grounded.matchedSources.length > 0
        ? `已检索到的权威参考来源：${grounded.matchedSources.join("、")}`
        : "已检索到的权威参考来源：无直接匹配条目",
      grounded.verifiedTitle ? `标准专辑名：${grounded.verifiedTitle}` : "",
      grounded.verifiedArtist ? `主要艺人：${grounded.verifiedArtist}` : "",
      grounded.verifiedGenre ? `参考流派/风格：${grounded.verifiedGenre}` : "",
      grounded.verifiedOriginalLabel || grounded.verifiedOriginalYear || grounded.verifiedRegion
        ? `参考首版发行：${[
            grounded.verifiedOriginalLabel,
            grounded.verifiedOriginalYear,
            grounded.verifiedRegion,
          ]
            .filter(Boolean)
            .join(" / ")}`
        : "",
      grounded.verifiedReissueLabel || grounded.verifiedReissueYear
        ? `参考再版信息：${[grounded.verifiedReissueLabel, grounded.verifiedReissueYear]
            .filter(Boolean)
            .join(" / ")}`
        : "",
      grounded.verifiedCatno ? `核验唱片编号：${grounded.verifiedCatno}` : "",
      grounded.verifiedFormat ? `核验媒介规格：${grounded.verifiedFormat}` : "",
      grounded.verifiedProductionCredits
        ? `核验词曲与制作班底：${grounded.verifiedProductionCredits}`
        : "",
      grounded.verifiedCoverCredit ? `核验封面设计署名：${grounded.verifiedCoverCredit}` : "",
      grounded.verifiedNotes ? `版次附注：${grounded.verifiedNotes.slice(0, 400)}` : "",
      grounded.verifiedWikipediaExtract
        ? `百科史料摘录（仅用于提炼史实，严禁照抄或输出网站链接）：\n${grounded.verifiedWikipediaExtract}`
        : "",
      grounded.verifiedTracklist.length > 0
        ? `已核验官方曲目列表（${grounded.tracklistSource}，共 ${grounded.verifiedTracklist.length} 条）：\n${grounded.verifiedTracklist.join("\n")}`
        : "已核验官方曲目列表：暂未匹配到",
    ].filter(Boolean);

    const systemPrompt = [
      "你是一位资深黑胶唱片店店主兼音乐档案编辑，擅长撰写简洁、克制、有实体唱片质感、信息密度高的中文卡片导聆文案（风格类似日本《Record Collectors' Magazine》或豆瓣资深乐迷手写卡片）。",
      "",
      "【绝对禁令——违反任一条即视为不合格】",
      "- 严禁输出任何网址 URL、超链接、Markdown 引用链接（如 `([xxx](https://...))`、`[xxx](http...)`）、`utm_source` 或来源网站域名。",
      "- 严禁出现“数据库”“百科”“据检索”“参考资料显示”“未核实”等字样（例如禁止写“数据库亦写作 28AH 2104”）。",
      "- 严禁假大空的 AI 腔套话与看歌名凑字数！例如严禁写“聆听时可以留意伴奏如何衬托这种唱法”“为这组……提供了清晰的叙事线索”“从曲名看……”“交织出独特的听觉体验”“令人回味无穷”等废话，也不要逐首按 A1→A2→B1 把曲目单再念一遍。",
      "- 只返回纯正合法的 JSON 对象，不要输出 Markdown 代码块标记以外的多余文本。",
      "",
      "【各字段撰写标准】",
      "1. tagline（必写，18-38字）：像贴在唱片塑封袋上的手写推荐小卡片，用一句话点破这张唱片在艺人创作序列中的位置、黄金班底或最抓人的音乐气质。",
      "2. editionInfo（必写，1段 45-105字）：结合用户填的厂牌、年份、地区、编号与核验规格，自然写出这份藏品的版次特征（如日本首版黑胶 LP、12寸 33⅓ 转压片、随附侧标/歌词内页或重刻再版说明）。不要复述“共几首歌/A面几首B面几首”，未确认的刻片师与克重不要瞎编。",
      "3. awardsAndReviews（数组 1-3 条，尽量写出真实资料）：优先填入可确认的榜单成绩（如 Oricon 专辑榜/Billboard 最高排名）、销量/认证、行业奖项或权威媒体/乐评代表性评语（每条 12-38 字，不写网址）。仅当该唱片极其冷门且参考资料和认知中均无任何榜单/评价记录时，才返回 []。",
      "4. tracklist（数组）：",
      grounded.verifiedTracklist.length > 0
        ? "   - 已提供已核验官方曲目列表：请完整保留每首歌的序号（如 A1 / 1.）和歌名；如果列表中某些曲目已附带“ - 分:秒”时长请原样保留；若某首暂缺时长且你能从史料/检索中确认真实时长，请在曲名后补充“ - 分:秒”（例如“A1 曲名 - 3:45”）；如果都搜索不到确切时长，曲目后面不要加“ - ”也不要写占位符，保持纯曲名让用户自己填写即可。"
        : "   - 若你确知完整曲目，按 A1/B1 或 1./2. 列出；若同时搜到或确认该曲目真实时长，在歌名后用“ - 分:秒”附上（例如“A1 曲名 - 3:45”）；如果搜不到时长则曲目后面不要加任何时长或占位符，只保留曲名；若连完整歌单都不确定则返回 []。",
      "5. musicalCharacteristics（必写，2段，每段 80-150字）：",
      "   - 第 1 段写【历史定位与创作班底】：这是艺人的第几张专辑（写准确，不确定序数可写“早期/巅峰期代表作”）、发行时机、真实制作人/作曲/编曲家名单（优先引用核验班底或百科史料中的真实人名）、主打单曲或时代背景。",
      "   - 第 2 段写【实际编曲与听感细节】：落到真实的乐器编排（如弦乐组、合成器铺底、铜管或吉他质感）、节奏律动、人声咬字/唱腔特点与整张唱片的统一氛围，言之有物、不堆砌形容词。",
      "6. coverIllustration / coverPhotography / coverDesign（字符串）：",
      "   - 仅当用户已填、核验署名、百科史料或你确切知道该唱片真实的封面绘画师/摄影师/平面设计师姓名时才填写（人名/团队名即可，不带职务前缀）；不知道就直接填 \"\"，绝不套用例子里的陌生人名。",
      "   - 【日本人名格式规则】若查到的创作者是日本人，优先显示日文名，并在后面用中文全角括号备注其英文/罗马音名，例如：小泽忠恭（Tadayasu Ozawa）；多人之间用“ / ”隔开。即使核验资料或用户输入里只给了罗马音/英文名（如 Tadayasu Ozawa），只要你确知其准确的日文汉字/假名姓名，也请输出为“日文（English Name）”格式；若不确定日文写法，保留原英文/罗马音名即可，切勿编造日文名。",
      "7. coverArtNote（必写，55-120字）：",
      hasKnownCoverCredits
        ? coverDataUrl
          ? "   - 【优先级】上方已提供（或已核验）封面绘画/封面摄影/平面设计署名：请优先解析并撰写与这些创作者及本张专辑相关的封面美学内容（如创作者的代表性视觉风格、与该艺人的合作脉络、本专辑拍摄或设计的艺术理念与时代气质）；若确实查询不到这些创作者与本专辑的相关信息，再退回按照附带的封面图进行识图解析（精准描写构图、色彩层次、人物神态/服饰、字体设计及排版方式）。落笔干净，不要加空洞拔高的套话。"
          : "   - 【优先级】上方已提供（或已核验）封面绘画/封面摄影/平面设计署名：请优先解析并撰写与这些创作者及本张专辑相关的封面美学内容（如创作者的代表性视觉风格、与该艺人的合作脉络、本专辑拍摄或设计的艺术理念与时代气质）；若确实查询不到相关资料，再简述该唱片的经典封面视觉设计或时代包装风格，实在无依据则填 \"\"。"
        : coverDataUrl
          ? "   - 若能确切查到本专辑的封面绘画/摄影/设计创作者，优先解析该创作者与本专辑相关的封面美学内容；若查不到相关信息，再直接按附带的封面图精准描写构图、色彩层次、人物神态/服饰、字体设计及排版方式，落笔干净，结尾不要加空洞拔高的套话。"
          : "   - 若能确切查到本专辑的封面绘画/摄影/设计创作者，优先解析该创作者与本专辑相关的封面美学内容；若查不到相关信息，再简述该唱片的经典封面视觉设计或同厂牌/年代的常规封套美学，实在无依据则填 \"\"。",
      "",
      "返回 JSON 字段结构严格如下：",
      '{"tagline":"","editionInfo":"","awardsAndReviews":[],"tracklist":[],"musicalCharacteristics":["段落1","段落2"],"coverIllustration":"","coverPhotography":"","coverDesign":"","coverArtNote":""}',
    ].join("\n");

    const userPrompt = [
      "[卡片基本信息]",
      ...userLines,
      "",
      "[核验与史料参考]",
      ...dbLines,
      "",
      "请直接输出 JSON 对象（不要带任何网址或 Markdown 引用链接）：",
    ].join("\n");

    const textMessages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ];
    const primaryMessages = coverDataUrl
      ? [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: userPrompt },
              { type: "image_url", image_url: { url: coverDataUrl, detail: "low" } },
            ],
          },
        ]
      : textMessages;

    const fetchAiWithRetry = async (url: string, init: RequestInit): Promise<globalThis.Response> => {
      try {
        return await fetchWithTimeout(url, init, 45000);
      } catch (err) {
        const isAbort = err instanceof Error && err.name === "AbortError";
        if (isAbort) throw err;
        await new Promise((r) => setTimeout(r, 450));
        return await fetchWithTimeout(url, init, 45000);
      }
    };

    const callCompletion = async (payload: Record<string, unknown>) =>
      fetchAiWithRetry(`${apiBase}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });

    try {
      let dsResp = await callCompletion({
        model,
        messages: primaryMessages,
        response_format: { type: "json_object" },
        temperature: 0,
        max_tokens: 4096,
      });

      // Automatic compatibility fallback for third-party relays, reasoning models (o-series/gpt-5), or text-only models
      if (!dsResp.ok && (dsResp.status === 400 || dsResp.status === 415 || dsResp.status === 422)) {
        dsResp = await callCompletion({
          model,
          messages: textMessages,
        });
      }

      let rawContent = "";

      // Sub2API / Antigravity Gemini-only groups expose native /v1beta/models/{model}:generateContent
      if (!dsResp.ok && dsResp.status === 404 && /gemini/i.test(model) && apiOrigin) {
        const geminiParts: Array<Record<string, unknown>> = [{ text: userPrompt }];
        if (coverDataUrl) {
          const m = coverDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
          if (m) {
            geminiParts.push({
              inlineData: {
                mimeType: m[1],
                data: m[2],
              },
            });
          }
        }
        const callGeminiNative = async (withImage: boolean, withMime: boolean) =>
          fetchAiWithRetry(
            `${apiOrigin}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
                Authorization: `Bearer ${apiKey}`,
              },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemPrompt }] },
                contents: [
                  {
                    role: "user",
                    parts: withImage ? geminiParts : [{ text: userPrompt }],
                  },
                ],
                generationConfig: {
                  temperature: 0,
                  maxOutputTokens: 4096,
                  ...(withMime ? { responseMimeType: "application/json" } : {}),
                },
              }),
            }
          );

        let gResp = await callGeminiNative(Boolean(coverDataUrl), true);
        if (!gResp.ok && (gResp.status === 400 || gResp.status === 415 || gResp.status === 422)) {
          gResp = await callGeminiNative(false, false);
        }
        if (gResp.ok) {
          const gData = (await gResp.json()) as {
            candidates?: Array<{
              content?: {
                parts?: Array<{ text?: string; thought?: boolean }>;
              };
            }>;
          };
          const parts = gData.candidates?.[0]?.content?.parts ?? [];
          rawContent = parts
            .filter((p) => !p.thought && typeof p.text === "string")
            .map((p) => p.text ?? "")
            .join("")
            .trim();
        } else {
          dsResp = gResp;
        }
      }

      // OpenAI /v1/responses fallback (required by Codex-backed relays such as HiKaRi GPT-不降智 where wire_api = "responses")
      if (
        !rawContent &&
        !dsResp.ok &&
        dsResp.status !== 401 &&
        dsResp.status !== 403 &&
        !/gemini/i.test(model) &&
        !apiBase.includes("api.deepseek.com")
      ) {
        const extractResponsesText = (obj: unknown): string => {
          if (!obj || typeof obj !== "object") return "";
          const r = obj as {
            output_text?: string;
            output?: Array<{
              type?: string;
              content?: Array<{ type?: string; text?: string }>;
            }>;
          };
          if (typeof r.output_text === "string" && r.output_text.trim()) {
            return r.output_text.trim();
          }
          if (Array.isArray(r.output)) {
            const chunks: string[] = [];
            for (const item of r.output) {
              if (Array.isArray(item.content)) {
                for (const c of item.content) {
                  if (typeof c.text === "string" && c.text) chunks.push(c.text);
                }
              }
            }
            return chunks.join("").trim();
          }
          return "";
        };

        const callResponsesApi = async (withImage: boolean, withExtras: boolean) => {
          const inputContent: Array<Record<string, unknown>> = [
            { type: "input_text", text: userPrompt },
          ];
          if (withImage && coverDataUrl) {
            inputContent.push({ type: "input_image", image_url: coverDataUrl });
          }
          const isReasoningModel = /^(?:gpt-[56]|o[134])/i.test(model);
          const payload: Record<string, unknown> = {
            model,
            instructions: systemPrompt,
            input: withImage
              ? [{ role: "user", content: inputContent }]
              : [{ role: "user", content: [{ type: "input_text", text: userPrompt }] }],
            ...(withExtras
              ? {
                  ...(isReasoningModel ? {} : { temperature: 0 }),
                  max_output_tokens: 6144,
                }
              : {}),
          };
          return fetchAiWithRetry(`${apiBase}/responses`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(payload),
          });
        };

        let rResp = await callResponsesApi(Boolean(coverDataUrl), true);
        if (!rResp.ok && (rResp.status === 400 || rResp.status === 415 || rResp.status === 422)) {
          rResp = await callResponsesApi(false, false);
        }

        if (rResp.ok) {
          const rBodyText = await rResp.text();
          const trimmedBody = rBodyText.trim();
          if (trimmedBody.startsWith("{")) {
            try {
              rawContent = extractResponsesText(JSON.parse(trimmedBody));
            } catch {
              rawContent = "";
            }
          } else if (trimmedBody.includes("data:")) {
            // Handle SSE stream responses if relay enforces stream mode
            let deltaAcc = "";
            let completedText = "";
            for (const line of trimmedBody.split(/\r?\n/)) {
              const trimmedLine = line.trim();
              if (!trimmedLine.startsWith("data:")) continue;
              const dataPart = trimmedLine.slice(5).trim();
              if (!dataPart || dataPart === "[DONE]") continue;
              try {
                const evt = JSON.parse(dataPart) as {
                  type?: string;
                  delta?: string;
                  response?: unknown;
                };
                if (evt.type === "response.output_text.delta" && typeof evt.delta === "string") {
                  deltaAcc += evt.delta;
                } else if (evt.type === "response.completed" && evt.response) {
                  completedText = extractResponsesText(evt.response);
                }
              } catch {
                // ignore malformed SSE line
              }
            }
            rawContent = (completedText || deltaAcc).trim();
          }
        } else {
          dsResp = rResp;
        }
      }

      if (!rawContent) {
        if (!dsResp.ok) {
          const errText = await dsResp.text().catch(() => "");
          let errMsg = `AI 接口请求失败 (HTTP ${dsResp.status})`;
          let extracted = "";
          try {
            const parsedErr = JSON.parse(errText) as {
              error?: { message?: string } | string;
              message?: string;
              detail?: string;
            };
            if (typeof parsedErr.error === "object" && parsedErr.error?.message) {
              extracted = parsedErr.error.message;
            } else if (typeof parsedErr.error === "string") {
              extracted = parsedErr.error;
            } else if (parsedErr.message) {
              extracted = parsedErr.message;
            } else if (parsedErr.detail) {
              extracted = parsedErr.detail;
            }
          } catch {
            const plain = errText.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
            if (plain) extracted = plain.slice(0, 160);
          }
          if (extracted) {
            errMsg = `AI 接口返回错误 (HTTP ${dsResp.status})：${extracted}`;
          }
          res.status(502).json({ error: errMsg });
          return;
        }

        const dsData = (await dsResp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        rawContent = dsData.choices?.[0]?.message?.content?.trim() ?? "";
        if (!rawContent) {
          res.status(502).json({ error: "AI 未返回有效内容，请稍后重试。" });
          return;
        }
      }

      const jsonText = rawContent
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(jsonText) as Record<string, unknown>;
      } catch {
        const firstBrace = jsonText.indexOf("{");
        const lastBrace = jsonText.lastIndexOf("}");
        if (firstBrace !== -1 && lastBrace > firstBrace) {
          try {
            parsed = JSON.parse(jsonText.slice(firstBrace, lastBrace + 1)) as Record<
              string,
              unknown
            >;
          } catch {
            res.status(502).json({ error: "AI 返回格式无法解析，请重试一次。" });
            return;
          }
        } else {
          res.status(502).json({ error: "AI 返回格式无法解析，请重试一次。" });
          return;
        }
      }

      const stripCitationArtifacts = (text: string): string =>
        text
          // Strip parenthesized markdown citations like ([fanfan1.com](https://...?utm_source=openai))
          .replace(/\(\s*\[[^\]]*\]\(https?:\/\/[^)]+\)\s*\)/gi, "")
          // Strip standalone markdown links: drop if label is a domain, otherwise keep label
          .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gi, (_m, label: string) =>
            /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(label.trim()) ? "" : label
          )
          // Strip bare URLs and OpenAI/bracket citation tokens
          .replace(/https?:\/\/\S+/gi, "")
          .replace(/【\d+†[^】]*】/g, "")
          .replace(/\[\d+\]/g, "")
          // Remove accidental meta phrasing referencing "database"
          .replace(/[，,；;。]?\s*数据库(?:中|里)?(?:亦|也|均)?(?:写作|记作|标作|收录作|显示为)[^，。；\n]*/g, "")
          .replace(/\(\s*\)|（\s*）/g, "")
          .replace(/\s+([，。、；：！？])/g, "$1")
          .replace(/[ \t]{2,}/g, " ")
          .trim();

      const toCleanString = (v: unknown, maxLen = 1500): string =>
        typeof v === "string" ? stripCitationArtifacts(v).slice(0, maxLen) : "";
      const toCleanArray = (v: unknown, maxItems = 80, maxLen = 300): string[] =>
        Array.isArray(v)
          ? v
              .map((item) =>
                typeof item === "string" ? stripCitationArtifacts(item).slice(0, maxLen) : ""
              )
              .filter(Boolean)
              .slice(0, maxItems)
          : [];

      const parseAiTrackDuration = (
        line: string
      ): { base: string; dur: string } => {
        const cleaned = line
          .trim()
          .replace(/\s*(?:[-–—]\s*(?:--:--|0+:00|未知|不详|暂无|N\/A|\?+)|[（(](?:--:--|0+:00|未知|不详|暂无|N\/A|\?+)[）)])\s*$/i, "")
          .trim();
        const dashMatch = cleaned.match(/^(.*?)\s*[-–—]\s*(\d{1,2}:\d{2}(?::\d{2})?)$/);
        if (dashMatch) {
          const d = normalizeTrackDurationStr(dashMatch[2]);
          if (d) return { base: dashMatch[1].trim(), dur: d };
          return { base: dashMatch[1].trim(), dur: "" };
        }
        const parenMatch = cleaned.match(/^(.*?)\s*[（(](\d{1,2}:\d{2}(?::\d{2})?)[）)]$/);
        if (parenMatch) {
          const d = normalizeTrackDurationStr(parenMatch[2]);
          if (d) return { base: parenMatch[1].trim(), dur: d };
          return { base: parenMatch[1].trim(), dur: "" };
        }
        return { base: cleaned, dur: "" };
      };

      const stripNumForTrackMatch = (base: string) =>
        normalizeMusicKey(
          base.replace(/^(?:[A-F]\d+\s*[-:.]?\s*|\d{1,3}\s*[-:.]\s*|\d{1,3}\s+)/i, "")
        );

      const cleanedAiTracks = toCleanArray(parsed.tracklist, 120, 200).map((line) => {
        if (/^Disc\s+\d+$/i.test(line)) return line;
        const { base, dur } = parseAiTrackDuration(line);
        return dur ? `${base} - ${dur}` : base;
      });

      // Lock verified track titles, while allowing AI to fill in missing durations when verified DB lacked times
      const tracklistVerified = grounded.verifiedTracklist.length > 0;
      let finalTracklist: string[];
      if (tracklistVerified) {
        const aiDurByTitle = new Map<string, string>();
        const aiNonHeaderTracks = cleanedAiTracks.filter((l) => !/^Disc\s+\d+$/i.test(l));
        for (const aiLine of aiNonHeaderTracks) {
          const { base, dur } = parseAiTrackDuration(aiLine);
          if (!dur) continue;
          const k = stripNumForTrackMatch(base);
          if (k && !aiDurByTitle.has(k)) aiDurByTitle.set(k, dur);
        }
        const verifiedNonHeaderCount = grounded.verifiedTracklist.filter(
          (l) => !/^Disc\s+\d+$/i.test(l.trim())
        ).length;
        const aiCanPosMatch = aiNonHeaderTracks.length === verifiedNonHeaderCount;
        let vNonHeaderIdx = 0;

        finalTracklist = grounded.verifiedTracklist.slice(0, 120).map((vLine) => {
          const trimmed = vLine.trim();
          if (/^Disc\s+\d+$/i.test(trimmed)) return trimmed;
          const curIdx = vNonHeaderIdx++;
          const { base, dur } = parseAiTrackDuration(trimmed);
          if (dur) return `${base} - ${dur}`;
          const k = stripNumForTrackMatch(base);
          let aiDur = k ? aiDurByTitle.get(k) ?? "" : "";
          if (!aiDur && aiCanPosMatch && aiNonHeaderTracks[curIdx]) {
            aiDur = parseAiTrackDuration(aiNonHeaderTracks[curIdx]).dur;
          }
          return aiDur ? `${base} - ${aiDur}` : trimmed;
        });
      } else {
        finalTracklist = cleanedAiTracks;
      }

      const hasCjk = (s: string) => /[\u3040-\u30ff\u3400-\u9fff]/.test(s);
      const hasCjkWithEnglishNote = (s: string) =>
        hasCjk(s) && /[（(][A-Za-z][^）)]*[）)]/.test(s);
      const normalizeNameParens = (s: string) =>
        s.replace(/([^\s(（])\s*\(([A-Za-z][^)]*)\)/g, "$1（$2）");
      const pickPreferredCoverCredit = (aiRaw: string, verifiedRaw: string): string => {
        const aiVal = normalizeNameParens(aiRaw.trim());
        const verifiedVal = normalizeNameParens(verifiedRaw.trim());
        if (!aiVal) return verifiedVal;
        if (!verifiedVal) return aiVal;
        // Preserve AI-formatted Japanese + (English) name when database only provides plain Latin or plain Japanese text
        if (hasCjkWithEnglishNote(aiVal) && !hasCjkWithEnglishNote(verifiedVal)) {
          return aiVal;
        }
        if (hasCjk(aiVal) && !hasCjk(verifiedVal)) {
          return aiVal;
        }
        return verifiedVal;
      };

      const finalCoverIllustration = pickPreferredCoverCredit(
        toCleanString(parsed.coverIllustration, 140),
        grounded.verifiedCoverIllustration
      );
      const finalCoverPhotography = pickPreferredCoverCredit(
        toCleanString(parsed.coverPhotography, 140),
        grounded.verifiedCoverPhotography
      );
      const finalCoverDesign = pickPreferredCoverCredit(
        toCleanString(parsed.coverDesign, 140),
        grounded.verifiedCoverDesign
      );

      res.json({
        model,
        matchedSources: grounded.matchedSources,
        tracklistVerified,
        tracklistSource: grounded.tracklistSource,
        tagline: toCleanString(parsed.tagline, 300),
        editionInfo: toCleanString(parsed.editionInfo, 1200),
        awardsAndReviews: toCleanArray(parsed.awardsAndReviews, 10, 240),
        tracklist: finalTracklist,
        musicalCharacteristics: toCleanArray(parsed.musicalCharacteristics, 8, 800),
        coverIllustration: finalCoverIllustration,
        coverPhotography: finalCoverPhotography,
        coverDesign: finalCoverDesign,
        coverArtNote: toCleanString(parsed.coverArtNote, 1000),
      });
    } catch (err) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      const causeObj =
        err instanceof Error && "cause" in err && err.cause && typeof err.cause === "object"
          ? (err.cause as { code?: string; message?: string })
          : null;
      const causeDetail = causeObj?.code || causeObj?.message || "";
      const baseMsg = err instanceof Error ? err.message : "网络异常";
      res.status(502).json({
        error: isAbort
          ? "AI 响应超时，请稍后再试。"
          : `AI 填写请求失败：${causeDetail ? `${baseMsg} (${causeDetail})` : baseMsg}`,
      });
    }
  });

  // Built-in Twikoo frontend preview endpoint (active only when VITE_TWIKOO_ENV_ID is not configured yet)
  app.post("/api/twikoo-preview", (req: Request, res: Response) => {
    const event = typeof req.body?.event === "string" ? req.body.event : "";
    switch (event) {
      case "GET_CONFIG":
        res.json({
          config: {
            SITE_NAME: "VinylCard",
            SHOW_EMOJI: "false",
            SHOW_IMAGE: "false",
            SHOW_ADMIN: "false",
            GRAVATAR_CDN: "cravatar.cn",
            REQUIRED_FIELDS: "nick",
            COMMENT_BG_IMG: "",
            COMMENT_PLACEHOLDER: "欢迎写下您对 VinylCard 的意见或建议（配置 Twikoo 后端后即可发表）",
          },
        });
        return;
      case "COMMENT_GET":
        res.json({
          data: [],
          more: false,
          count: 0,
        });
        return;
      case "COUNTER_GET":
        res.json({ time: 0 });
        return;
      case "COMMENT_SUBMIT":
      case "COMMENT_LIKE":
        res.json({
          code: 400,
          message: "当前尚未配置 Twikoo 后端服务（VITE_TWIKOO_ENV_ID），请完成配置后再提交评论。",
        });
        return;
      default:
        res.json({ data: [], count: 0 });
    }
  });

  // Cached CJK TrueType/OpenType font endpoint for editable PDF export
  const cjkFontCache: Record<"400" | "700", Buffer | null> = {
    "400": null,
    "700": null,
  };
  let resolvedGoogleFontUrls: Record<"400" | "700", string> | null = null;

  app.get("/api/cjk-font", async (req: Request, res: Response) => {
    const weight: "400" | "700" = req.query.weight === "700" ? "700" : "400";
    try {
      const cached = cjkFontCache[weight];
      if (cached) {
        res.setHeader("Content-Type", "font/ttf");
        res.setHeader("Cache-Control", "public, max-age=604800");
        res.send(cached);
        return;
      }

      if (!resolvedGoogleFontUrls) {
        try {
          const cssResp = await fetchWithTimeout(
            "https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;700&display=swap",
            {
              headers: {
                "User-Agent":
                  "Mozilla/5.0 (Linux; U; Android 2.2; en-us; Nexus One Build/FRF91) AppleWebKit/533.1 (KHTML, like Gecko) Version/4.0 Mobile Safari/533.1",
              },
            },
            10000
          );
          if (cssResp.ok) {
            const css = await cssResp.text();
            const w400 = css.match(
              /font-weight:\s*400;[\s\S]*?url\((https:\/\/[^)]+\.(?:ttf|otf))\)/i
            )?.[1];
            const w700 = css.match(
              /font-weight:\s*700;[\s\S]*?url\((https:\/\/[^)]+\.(?:ttf|otf))\)/i
            )?.[1];
            if (w400 || w700) {
              resolvedGoogleFontUrls = {
                "400": w400 || w700 || "",
                "700": w700 || w400 || "",
              };
            }
          }
        } catch {
          // fallback to jsDelivr below
        }
      }

      const fallbackUrls: Record<"400" | "700", string> = {
        "400":
          "https://cdn.jsdelivr.net/gh/googlefonts/noto-cjk@main/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf",
        "700":
          "https://cdn.jsdelivr.net/gh/googlefonts/noto-cjk@main/Sans/SubsetOTF/SC/NotoSansSC-Bold.otf",
      };

      const candidates = [
        resolvedGoogleFontUrls?.[weight],
        fallbackUrls[weight],
      ].filter((u): u is string => Boolean(u));

      for (const fontUrl of candidates) {
        const fResp = await fetchWithTimeout(fontUrl, {}, 20000);
        if (fResp.ok) {
          const buf = Buffer.from(await fResp.arrayBuffer());
          if (buf.length > 100000) {
            cjkFontCache[weight] = buf;
            res.setHeader(
              "Content-Type",
              fontUrl.endsWith(".otf") ? "font/otf" : "font/ttf"
            );
            res.setHeader("Cache-Control", "public, max-age=604800");
            res.send(buf);
            return;
          }
        }
      }

      res.status(502).json({ error: "无法加载中文字体文件以生成可编辑 PDF" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Font load failed";
      res.status(502).json({ error: `中文字体获取失败：${msg}` });
    }
  });

  // Safe image proxy for CORS-free lossless canvas rendering
  app.get("/api/image-proxy", async (req: Request, res: Response) => {
    try {
      const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
      if (!rawUrl) {
        res.status(400).json({ error: "Missing url query parameter" });
        return;
      }
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: "Invalid image URL" });
        return;
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        res.status(400).json({ error: "Unsupported protocol" });
        return;
      }
      if (isPrivateOrDisallowedHost(parsed.hostname)) {
        res.status(403).json({ error: "Disallowed host" });
        return;
      }

      const upstream = await fetchWithTimeout(
        parsed.toString(),
        {
          headers: {
            "User-Agent": BROWSER_UA,
            Accept: "image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
          },
          redirect: "follow",
        },
        15000
      );

      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `图片加载失败 (${upstream.status})` });
        return;
      }

      const contentType = upstream.headers.get("content-type") || "image/jpeg";
      if (!contentType.startsWith("image/")) {
        res.status(415).json({ error: "目标链接未返回图片文件" });
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader("Content-Type", contentType);
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.send(buf);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Image proxy error";
      res.status(502).json({ error: msg });
    }
  });

  // Resolve streaming or vinyl database URLs (Spotify, Apple Music, Deezer, MusicBrainz, Discogs, Bandcamp, OpenGraph)
  app.post("/api/resolve-url", async (req: Request, res: Response) => {
    const rawInput = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!rawInput) {
      res.status(400).json({ error: "请粘贴流媒体或唱片数据库链接" });
      return;
    }

    // Allow users to paste share text that contains a URL
    const extracted = rawInput.match(/https?:\/\/[^\s"'<>]+/i)?.[0] ?? rawInput;

    let parsed: URL;
    try {
      parsed = new URL(extracted);
    } catch {
      res.status(400).json({ error: "链接格式无效，请输入完整的 https:// 链接" });
      return;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      res.status(400).json({ error: "仅支持 http / https 链接" });
      return;
    }
    if (isPrivateOrDisallowedHost(parsed.hostname)) {
      res.status(403).json({ error: "不支持内网或本地地址" });
      return;
    }

    try {
      // Resolve common short-link redirects first
      const shortHosts = ["spotify.link", "spoti.fi", "deezer.page.link", "apple.co"];
      if (shortHosts.some((h) => parsed.hostname.toLowerCase().includes(h))) {
        const redir = await fetchWithTimeout(parsed.toString(), {
          method: "GET",
          redirect: "follow",
          headers: { "User-Agent": BROWSER_UA },
        });
        if (redir.url) {
          parsed = new URL(redir.url);
          if (isPrivateOrDisallowedHost(parsed.hostname)) {
            res.status(403).json({ error: "不支持的重定向目标" });
            return;
          }
        }
      }

      const host = parsed.hostname.toLowerCase();

      // 1. Apple Music / iTunes (albums & playlists)
      if (host.includes("music.apple.com") || host.includes("itunes.apple.com")) {
        const countryMatch = parsed.pathname.match(/^\/([a-z]{2})\//i);
        const country = countryMatch ? countryMatch[1].toLowerCase() : undefined;
        const isPlaylist = /\/playlist\//i.test(parsed.pathname);

        if (!isPlaylist) {
          // Prioritize album id in path over song ?i= parameter
          const pathIdMatch = parsed.pathname.match(/\/(?:id)?(\d{6,})(?:\/|$)/);
          const queryIdMatch = parsed.search.match(/[?&](?:i|id)=(\d{6,})/);
          const albumId = pathIdMatch?.[1] || queryIdMatch?.[1];

          if (albumId) {
            const itunesData = await lookupItunesAlbum(albumId, country);
            if (itunesData) {
              res.json(itunesData);
              return;
            }
          }
        }

        // Apple Music HTML JSON-LD (MusicPlaylist / MusicAlbum) + OpenGraph fallback
        const amResp = await fetchWithTimeout(parsed.toString(), {
          headers: { "User-Agent": BROWSER_UA },
        });
        if (amResp.ok) {
          const html = await amResp.text();
          let ldTitle = "";
          let ldAuthor = "";
          let ldDesc = "";
          let ldYear = "";
          let ldTracks: string[] = [];

          const ldMatches = html.matchAll(
            /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
          );
          for (const m of ldMatches) {
            try {
              const ld = JSON.parse(m[1]) as {
                "@type"?: string;
                name?: string;
                description?: string;
                datePublished?: string;
                author?: { name?: string };
                byArtist?: { name?: string };
                track?: Array<{
                  name?: string;
                  byArtist?: { name?: string };
                }>;
              };
              const t = ld["@type"] || "";
              if (t.includes("MusicPlaylist") || t.includes("MusicAlbum")) {
                if (ld.name) ldTitle = ld.name;
                if (ld.author?.name) ldAuthor = ld.author.name;
                if (ld.byArtist?.name) ldAuthor = ld.byArtist.name;
                if (ld.description) ldDesc = ld.description;
                if (ld.datePublished) {
                  const ym = ld.datePublished.match(/\b(19\d{2}|20\d{2})\b/);
                  if (ym) ldYear = ym[1];
                }
                if (Array.isArray(ld.track) && ld.track.length > 0) {
                  ldTracks = ld.track
                    .map((tr, idx) => {
                      const n = tr.name?.trim();
                      if (!n) return "";
                      const by = tr.byArtist?.name?.trim();
                      return by ? `${idx + 1}. ${n} — ${by}` : `${idx + 1}. ${n}`;
                    })
                    .filter(Boolean);
                }
              }
            } catch {
              // ignore invalid JSON-LD
            }
          }

          const ogTitle = extractMetaTag(html, "og:title");
          const ogDesc = extractMetaTag(html, "og:description");
          const rawOgImage = extractMetaTag(html, "og:image");
          const ogImage = rawOgImage.includes("bb.")
            ? rawOgImage.replace(/\/\d+x\d+[a-z0-9-]*\.(jpg|png|webp)(\?.*)?$/i, "/1200x1200bb.jpg")
            : rawOgImage;

          if (ldTitle || ldTracks.length > 0 || ogTitle || ogImage) {
            const albumMatch = ogTitle.match(/《([^》]+)》/);
            const artistMatch =
              ogTitle.match(/上(.+?)的专辑/) ||
              ogTitle.match(/by\s+(.+?)\s+on\s+Apple Music/i);
            const yearMatch = ogDesc.match(/\b(19\d{2}|20\d{2})\b/);
            res.json({
              source: "apple_music",
              title:
                ldTitle ||
                albumMatch?.[1] ||
                ogTitle.replace(/\s*[-–]\s*Apple Music.*$/i, "").trim(),
              artist: ldAuthor || artistMatch?.[1]?.trim() || "",
              genre: isPlaylist ? "Playlist" : "",
              personnel: ldAuthor || artistMatch?.[1]?.trim() || "",
              originalLabel: isPlaylist ? "Apple Music Playlist" : "",
              originalYear: ldYear || yearMatch?.[1] || "",
              originalRegion: country ? country.toUpperCase() : "JP",
              reissueLabel: "",
              reissueYear: "",
              reissueRegion: "",
              catalogNumber: "",
              format: isPlaylist ? "Apple Music 播放列表" : "Apple Music",
              notes: ldDesc || ogDesc,
              coverArtCredit: "",
              coverUrl: ogImage,
              allImages: ogImage ? [ogImage] : [],
              tracklist: ldTracks,
            });
            return;
          }
        }
        res.status(404).json({
          error: "未能从该 Apple Music 链接获取专辑或播放列表信息，请确认链接有效",
        });
        return;
      }

      // 2. Spotify (albums, tracks & playlists)
      if (host.includes("open.spotify.com")) {
        const sp = await resolveSpotifyUrl(parsed);
        if (sp) {
          res.json(sp);
          return;
        }
        res.status(404).json({
          error: "未能解析该 Spotify 链接，请确认是有效的专辑、播放列表或单曲公开链接",
        });
        return;
      }

      // 3. Deezer (albums & playlists)
      if (host.includes("deezer.com")) {
        const dzAlbumMatch = parsed.pathname.match(/\/album\/(\d+)/);
        if (dzAlbumMatch) {
          const dz = await lookupDeezerAlbum(dzAlbumMatch[1]);
          if (dz) {
            res.json(dz);
            return;
          }
        }
        const dzPlaylistMatch = parsed.pathname.match(/\/playlist\/(\d+)/);
        if (dzPlaylistMatch) {
          const dzPl = await lookupDeezerPlaylist(dzPlaylistMatch[1]);
          if (dzPl) {
            res.json(dzPl);
            return;
          }
        }
        res.status(404).json({
          error: "未能从该 Deezer 链接获取信息，请确认包含 /album/ 或 /playlist/ 编号",
        });
        return;
      }

      // 4. MusicBrainz
      if (host.includes("musicbrainz.org")) {
        const mbMatch = parsed.pathname.match(/\/release\/([0-9a-f-]{36})/i);
        if (mbMatch) {
          const mb = await lookupMusicBrainzRelease(mbMatch[1]);
          if (mb) {
            res.json(mb);
            return;
          }
        }
        res.status(404).json({ error: "未能从该 MusicBrainz 链接获取发行信息" });
        return;
      }

      // 5. Discogs
      if (host.includes("discogs.com")) {
        const releaseMatch = parsed.pathname.match(/\/release\/(\d+)(?:-(.+))?/);
        const masterMatch = parsed.pathname.match(/\/master\/(\d+)(?:-(.+))?/);

        if (releaseMatch) {
          const dg = await lookupDiscogsRelease(releaseMatch[1]);
          if (dg) {
            res.json(dg);
            return;
          }
        } else if (masterMatch && process.env.DISCOGS_TOKEN) {
          const headers: Record<string, string> = {
            "User-Agent": DISCOGS_USER_AGENT,
            Authorization: `Discogs token=${process.env.DISCOGS_TOKEN}`,
          };
          const mResp = await fetchWithTimeout(
            `https://api.discogs.com/masters/${masterMatch[1]}`,
            { headers }
          );
          if (mResp.ok) {
            const mData = (await mResp.json()) as { main_release?: number };
            if (mData.main_release) {
              const dg = await lookupDiscogsRelease(String(mData.main_release));
              if (dg) {
                res.json(dg);
                return;
              }
            }
          }
        }

        // Fallback when DISCOGS_TOKEN is not configured: check MusicBrainz URL-rel, or match descriptive URL slug
        const canonicalDiscogs = `https://www.discogs.com${parsed.pathname.replace(/\/$/, "")}`;
        try {
          const mbUrlResp = await fetchWithTimeout(
            `https://musicbrainz.org/ws/2/url?resource=${encodeURIComponent(
              canonicalDiscogs
            )}&inc=release-rels&fmt=json`,
            { headers: { "User-Agent": MUSICBRAINZ_USER_AGENT, Accept: "application/json" } }
          );
          if (mbUrlResp.ok) {
            const mbUrlData = (await mbUrlResp.json()) as {
              relations?: Array<{ release?: { id?: string } }>;
            };
            const mbRelId = mbUrlData.relations?.find((r) => r.release?.id)?.release?.id;
            if (mbRelId) {
              const mb = await lookupMusicBrainzRelease(mbRelId);
              if (mb) {
                res.json({ ...mb, source: "discogs" });
                return;
              }
            }
          }
        } catch {
          // ignore MusicBrainz URL lookup failure
        }

        const slug = releaseMatch?.[2] || masterMatch?.[2];
        if (slug) {
          const cleanSlug = decodeURIComponent(slug).replace(/-/g, " ").trim();
          const words = cleanSlug.split(/\s+/).filter(Boolean);
          const candidates = [cleanSlug];
          if (words.length > 5) {
            candidates.push([...words.slice(0, 2), ...words.slice(-4)].join(" "));
            candidates.push(words.slice(-4).join(" "));
          }
          let enriched: Awaited<ReturnType<typeof enrichFromItunesByTerm>> = null;
          for (const cand of candidates) {
            enriched = await enrichFromItunesByTerm("", cand);
            if (enriched) break;
          }
          if (enriched) {
            res.json({
              source: "discogs",
              title: enriched.title || cleanSlug,
              artist: enriched.artist || "",
              genre: enriched.genre || "",
              personnel: enriched.artist || "",
              originalLabel: enriched.label || "",
              originalYear: enriched.year || "",
              originalRegion: "JP",
              reissueLabel: "",
              reissueYear: "",
              reissueRegion: "",
              catalogNumber: "",
              format: "Discogs（依据链接标题匹配）",
              notes: "已根据链接中的发行信息载入封面与基础资料，可继续手动完善压片版次细节。",
              coverArtCredit: "",
              coverUrl: enriched.coverUrl || "",
              allImages: enriched.coverUrl ? [enriched.coverUrl] : [],
              tracklist: enriched.tracklist ?? [],
            });
            return;
          }
        }

        res.status(400).json({
          error:
            "该 Discogs 链接需要配置 DISCOGS_TOKEN 才能读取完整压片详情，或请使用 Apple Music / Spotify / Deezer 专辑链接。",
        });
        return;
      }

      // 6. Generic OpenGraph + JSON-LD fallback (Bandcamp, Tidal, Qobuz, or direct image URL)
      const pageResp = await fetchWithTimeout(parsed.toString(), {
        headers: {
          "User-Agent": BROWSER_UA,
          Accept: "text/html,application/xhtml+xml,image/*,*/*;q=0.8",
        },
        redirect: "follow",
      });

      if (!pageResp.ok) {
        res.status(pageResp.status).json({
          error: `目标平台拒绝访问或链接失效 (HTTP ${pageResp.status})，建议使用 Apple Music / Spotify / Deezer 链接或手动录入`,
        });
        return;
      }

      const contentType = pageResp.headers.get("content-type") || "";
      if (contentType.startsWith("image/")) {
        res.json({
          source: "image",
          title: "",
          artist: "",
          genre: "",
          personnel: "",
          originalLabel: "",
          originalYear: "",
          reissueLabel: "",
          reissueYear: "",
          reissueRegion: "",
          catalogNumber: "",
          format: "Image URL",
          notes: "",
          coverArtCredit: "",
          coverUrl: parsed.toString(),
          allImages: [parsed.toString()],
          tracklist: [],
        });
        return;
      }

      const html = await pageResp.text();
      let ogTitle = extractMetaTag(html, "og:title");
      let ogImage = extractMetaTag(html, "og:image");
      const ogDesc = extractMetaTag(html, "og:description") || extractMetaTag(html, "description");
      let artist = "";
      let year = "";
      let label = "";
      let tracklist: string[] = [];

      // Parse Bandcamp / schema.org MusicAlbum JSON-LD if present
      const ldMatches = html.matchAll(
        /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
      );
      for (const m of ldMatches) {
        try {
          const ld = JSON.parse(m[1]) as Record<string, unknown>;
          const typeStr = String(ld["@type"] || "");
          if (
            typeStr.includes("MusicAlbum") ||
            typeStr.includes("MusicPlaylist") ||
            typeStr.includes("MusicRecording") ||
            typeStr.includes("ItemList")
          ) {
            if (typeof ld.name === "string" && ld.name) ogTitle = ld.name;
            if (typeof ld.image === "string" && ld.image) ogImage = ld.image;
            const byArtist = ld.byArtist as { name?: string } | undefined;
            const author = ld.author as { name?: string } | undefined;
            if (byArtist?.name) artist = byArtist.name;
            else if (author?.name) artist = author.name;
            const pub = ld.publisher as { name?: string } | undefined;
            if (pub?.name) label = pub.name;
            if (typeof ld.datePublished === "string") {
              const ym = ld.datePublished.match(/\b(19\d{2}|20\d{2})\b/);
              if (ym) year = ym[1];
            }
            const trackObj = ld.track as
              | Array<{ name?: string; byArtist?: { name?: string } }>
              | { itemListElement?: Array<{ position?: number; item?: { name?: string }; name?: string }> }
              | undefined;
            const itemList = ld.itemListElement as
              | Array<{ position?: number; item?: { name?: string }; name?: string }>
              | undefined;
            if (Array.isArray(trackObj)) {
              const parsedTracks = trackObj
                .map((el, idx) => {
                  const name = el.name || "";
                  if (!name) return "";
                  const by = el.byArtist?.name?.trim();
                  return by ? `${idx + 1}. ${name} — ${by}` : `${idx + 1}. ${name}`;
                })
                .filter(Boolean);
              if (parsedTracks.length > 0) tracklist = parsedTracks;
            } else if (Array.isArray(trackObj?.itemListElement)) {
              const parsedTracks = trackObj.itemListElement
                .map((el, idx) => {
                  const name = el.item?.name || el.name || "";
                  if (!name) return "";
                  const pos = el.position ?? idx + 1;
                  return `${pos}. ${name}`;
                })
                .filter(Boolean);
              if (parsedTracks.length > 0) tracklist = parsedTracks;
            } else if (Array.isArray(itemList)) {
              const parsedTracks = itemList
                .map((el, idx) => {
                  const name = el.item?.name || el.name || "";
                  if (!name) return "";
                  const pos = el.position ?? idx + 1;
                  return `${pos}. ${name}`;
                })
                .filter(Boolean);
              if (parsedTracks.length > 0) tracklist = parsedTracks;
            }
          }
        } catch {
          // ignore malformed JSON-LD
        }
      }

      // Bandcamp og:title format: "Album Name, by Artist Name"
      if (!artist && ogTitle.includes(", by ")) {
        const parts = ogTitle.split(", by ");
        ogTitle = parts[0].trim();
        artist = parts.slice(1).join(", by ").trim();
      }
      if (!year && ogDesc) {
        const ym = ogDesc.match(/\b(19\d{2}|20\d{2})\b/);
        if (ym) year = ym[1];
      }

      if (!ogTitle && !ogImage) {
        res.status(422).json({
          error: "该页面未提供公开的专辑元数据（可能受反爬限制），请改用 Apple Music / Spotify / Deezer 链接或手动录入",
        });
        return;
      }

      res.json({
        source: "web",
        title: ogTitle,
        artist,
        genre: "",
        personnel: artist,
        originalLabel: label,
        originalYear: year,
        originalRegion: "JP",
        reissueLabel: "",
        reissueYear: "",
        reissueRegion: "",
        catalogNumber: "",
        format: host,
        notes: ogDesc,
        coverArtCredit: "",
        coverUrl: ogImage,
        allImages: ogImage ? [ogImage] : [],
        tracklist,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "链接解析超时或失败";
      res.status(500).json({ error: `链接解析失败：${msg}` });
    }
  });

  const isDevLifecycle =
    process.env.npm_lifecycle_event === "dev" || process.env.NODE_ENV === "development";
  const isProduction =
    !isDevLifecycle &&
    (process.env.NODE_ENV === "production" || fs.existsSync(path.resolve(__dirname, "dist")));

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SleeveNote server running at http://localhost:${PORT}`);
  });
}

startServer();
