import { playlistSnapshot } from "./support.playlist.mts";
import { AppError } from "@/middlewares/error.middleware.mts";

const defaultPlaylist = "PLIWBPG9C7s6c";
const playlistId = process.env.SUPPORTMI_YOUTUBE_PLAYLIST_ID?.trim() || defaultPlaylist;
const apiKey = process.env.YOUTUBE_API_KEY?.trim();
type Video = { id: string; title: string; duration?: string | null; publishedAt?: string; thumbnail?: string };
let cache: { expires: number; videos: Video[] } | undefined;

async function youtube<T>(path: string, params: Record<string, string>): Promise<T> {
  const url = new URL("https://www.googleapis.com/youtube/v3/" + path);
  for (const [key, value] of Object.entries({ ...params, key: apiKey! })) url.searchParams.set(key, value);
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("YouTube API unavailable");
  return await response.json() as T;
}

function duration(value?: string) {
  const m = value?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  const h = Number(m[1] || 0), min = Number(m[2] || 0), sec = Number(m[3] || 0);
  return (h ? h + ":" + String(min).padStart(2, "0") : String(min)) + ":" + String(sec).padStart(2, "0");
}

export async function getSupportVideos() {
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(playlistId)) throw new AppError("Invalid playlist configuration", 503);
  const playlistUrl = "https://www.youtube.com/playlist?list=" + playlistId;
  if (cache && cache.expires > Date.now()) return { playlistUrl, videos: cache.videos, source: "youtube" };
  if (apiKey) {
    try {
      type Item = { snippet?: { title?: string; publishedAt?: string; thumbnails?: { medium?: { url?: string } } }; contentDetails?: { videoId?: string; videoPublishedAt?: string } };
      const videos: Video[] = [];
      let pageToken = "";
      do {
        const page = await youtube<{ items: Item[]; nextPageToken?: string }>("playlistItems", {
          part: "snippet,contentDetails", playlistId, maxResults: "50", ...(pageToken ? { pageToken } : {}),
        });
        for (const item of page.items) {
          const id = item.contentDetails?.videoId, title = item.snippet?.title;
          if (id && /^[A-Za-z0-9_-]{11}$/.test(id) && title && !["Private video","Deleted video"].includes(title)) {
            videos.push({ id, title, publishedAt: item.contentDetails?.videoPublishedAt, thumbnail: item.snippet?.thumbnails?.medium?.url });
          }
        }
        pageToken = page.nextPageToken || "";
      } while (pageToken && videos.length < 1000);
      for (let i = 0; i < videos.length; i += 50) {
        const details = await youtube<{ items: { id: string; contentDetails?: { duration?: string } }[] }>("videos", {
          part: "contentDetails", id: videos.slice(i, i + 50).map(v => v.id).join(","),
        });
        const lengths = new Map(details.items.map(v => [v.id, duration(v.contentDetails?.duration)]));
        for (const video of videos.slice(i, i + 50)) video.duration = lengths.get(video.id);
      }
      cache = { videos, expires: Date.now() + 600000 };
      return { playlistUrl, videos, source: "youtube" };
    } catch {
      if (playlistId !== defaultPlaylist) throw new AppError("Could not load the YouTube playlist", 503);
      return { playlistUrl, videos: playlistSnapshot, source: "snapshot" };
    }
  }
  return { playlistUrl, videos: playlistId === defaultPlaylist ? playlistSnapshot : [], source: "snapshot" };
}

export function getSupportContact() {
  return {
    email: process.env.SUPPORT_EMAIL?.trim() || "bhakti.mane@raccainfotech.com",
    phone: process.env.SUPPORT_PHONE?.trim() || "+91 9326730094",
  };
}
