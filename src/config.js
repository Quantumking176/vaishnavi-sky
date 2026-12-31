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
  photosJsonUrl: "./data/photos.json?v=20261231v13",

  // Pre-baked WebP thumbnail sprite atlas for 0 ms instant star hover previews
  thumbAtlasMetaUrl: "./data/thumbs/meta.json?v=20261231v13",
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

  // North Star secret birthday note (edit freely anytime!)
  northStar: {
    hoverTitle: "The North Star",
    hoverSubtitle: "A note written for you",
    eyebrow: "You found the North Star",
    title: "Happiest Birthday Vaishnavi♥️",
    paragraphs: [
      {
        text: "I think it's quite obvious that you were my most important person in the past few years...",
        style: "lead",
      },
      "Your support, love, and care gave me enough motivation to move through the toughest phase of my life. Even in my worst times, you were always there, not to judge, not to taunt, but to stand with me against everything. And in my good days, I always find you smiling brighter than me like it's your success as well. ✨",
      "But even after all this, you are so generous to never ask for anything, not even a thanks.",
      {
        text: "AND THAT'S WHY, I LOVE EVERY PART OF YOU♥️",
        style: "highlight",
      },
      "Even the part you choose to hide from everyone, the part in which you cry alone, the part where you laugh without thinking what others think, the part where you want to be loved without asking... every one of them🎀",
      {
        lines: [
          "Everyone says \"You are my moon\", \"You are my Sun, Earth, Jupiter, or solar system\",",
          "But I want to say you are my universe♥️",
          "You are my Stars🎀",
          "You are my constellation ✨",
        ],
        style: "verse",
      },
      {
        text: "So, will you be my universe♥️?",
        style: "ask-soft",
      },
      "Forever, and stay with me like the North Star✨ I promise to love you till I have left none... I promise to fight against all odds if they are not in our favour... I promise I will make you mine... But will you be MINE💗?",
      {
        text: "Will You be my Girlfriend??",
        style: "question",
      },
    ],
    signoffLines: [
      "From: Your Mr. Hitler♥️",
      "To: My sweetest, motu♥️",
    ],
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
