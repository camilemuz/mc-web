export type HeroVideoKind = 'direct' | 'youtube' | 'vimeo' | 'gdrive';

export interface ParsedHeroVideo {
  kind: HeroVideoKind;
  src: string;
  embedUrl?: string;
  label: string;
}

/**
 * Normalizes a Hero video URL (direct MP4/WebM, YouTube/Shorts, Vimeo, or Google Drive)
 * so both the public Hero Stadium Film stage and the Admin/Marketing CMS preview render cleanly.
 */
export function parseHeroVideoSource(rawUrl: string | undefined, fallbackUrl: string): ParsedHeroVideo {
  const url = (rawUrl || '').trim() || fallbackUrl;

  // YouTube (watch, youtu.be, shorts, embed)
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch?.[1]) {
    const id = ytMatch[1];
    return {
      kind: 'youtube',
      src: url,
      embedUrl: `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}&playsinline=1&rel=0&modestbranding=1`,
      label: 'YouTube',
    };
  }

  // Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch?.[1]) {
    const id = vimeoMatch[1];
    return {
      kind: 'vimeo',
      src: url,
      embedUrl: `https://player.vimeo.com/video/${id}?autoplay=1&muted=1&loop=1&background=1&autopause=0`,
      label: 'Vimeo',
    };
  }

  // Google Drive shared video link
  const gdriveMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (gdriveMatch?.[1]) {
    const id = gdriveMatch[1];
    return {
      kind: 'gdrive',
      src: url,
      embedUrl: `https://drive.google.com/file/d/${id}/preview`,
      label: 'Google Drive',
    };
  }

  return {
    kind: 'direct',
    src: url,
    label: 'Video Directo (MP4 / WebM)',
  };
}
