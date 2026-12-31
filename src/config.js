/* ==========================================================
   Vaishnavi's Sky — Personal Configuration
   Edit anything here to customize the site without touching
   the 3D sky code.
   ========================================================== */

export const SITE_CONFIG = {
  herName: "Vaishnavi",
  title: "Vaishnavi's Sky",
  introSubtitle: "1,405 stars across the Milky Way — and a secret at the heart.",
  enterButtonLabel: "Enter the sky",

  // Anniversary / start date for the live days counter (17 April 2024)
  sinceDate: "2024-04-17",
  sinceLabel: "17 April 2024",

  // Opening painted scene artwork (shown full-bleed on load before zooming into space)
  introSceneUrl: "./assets/intro-scene.webp",
  introSceneMobileUrl: "./assets/intro-scene-mobile.webp",

  // Data file containing all photo/video links, timestamps & favorite flags
  photosJsonUrl: "./data/photos.json?v=20261231v11",

  // Pre-baked WebP thumbnail sprite atlas for 0 ms instant star hover previews
  thumbAtlasMetaUrl: "./data/thumbs/meta.json?v=20261231v11",
  thumbAtlasBaseUrl: "./data/thumbs/",

  // Background ambient track (automatically plays & drives gentle audio-reactive starlight)
  musicUrl: "./music.mp3",

  // Original Google Photos album link (reference for scripts/sync_album.py)
  albumUrl: "https://photos.app.goo.gl/m9ZnS84viknwPL1X9",

  // Gentle rotating messages when catching a big Wish Meteor
  wishMessages: [
    "You caught a shooting star — make a wish ✨",
    "Wish locked into the Milky Way ✨",
    "A wish for you, carried by the stars ✦",
    "Close your eyes for a second and make a wish ✨",
  ],

  // North Star secret love letter (edit freely whenever you're ready!)
  northStar: {
    hoverTitle: "The North Star",
    hoverSubtitle: "A note written for you",
    eyebrow: "You found the North Star",
    title: "For Vaishnavi",
    paragraphs: [
      "I wanted to give you something that felt a little like how you look to me — quiet, bright, and impossible to take my eyes off of.",
      "Every single star in this sky is a real moment of you: the smiles I didn't want to forget, the ordinary days that turned into my favorites, and all the little versions of you between then and now.",
      "If you zoom all the way into the center of the sky, you'll find the heart where all of it really lives. That's the part I'm worst at putting into words and best at feeling every day.",
      "Thank you for being my favorite view in the whole universe.",
    ],
    signoff: "Always yours ♥",
  },

  // Quiet interaction hints shown after entering
  hints: {
    desktop: "Hover a star · Scroll deep for the heart · Click a bright shooting star to make a wish",
    mobile: "Tap a star · Pinch deep for the heart · Tap a bright shooting star to make a wish",
  },

  // Google Photos dynamic sizing suffixes
  // Atlas handles 0 ms instant preview; =w360-rw sharpens silently if hovering longer.
  sizes: {
    preview: "=w360-rw",
    previewFallback: "=w360",
    fullDesktop: "=w1280-rw",
    fullMobile: "=w1080-rw",
    fullFallback: "=w1200",
    videoPrimary: "=m18",
    videoFallback: "=m22",
  },
};
