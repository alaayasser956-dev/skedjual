/** Picture shown when a Skedjual page is shared. Apps such as WhatsApp need the full address, never a relative one. */
const SHARE_IMAGE = "https://skedjual.com/images/share-preview.jpg";

export const sharePreview = [
  { property: "og:image", content: SHARE_IMAGE },
  { property: "og:image:width", content: "1200" },
  { property: "og:image:height", content: "630" },
  { property: "og:image:alt", content: "Skedjual: your clients book, you just show up" },
  { name: "twitter:card", content: "summary_large_image" },
  { name: "twitter:image", content: SHARE_IMAGE },
];
