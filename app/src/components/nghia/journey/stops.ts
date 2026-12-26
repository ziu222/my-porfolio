/**
 * One stop of the journey. *Stars* in `text` mark the words that stay bright. `tint` is the light of
 * the world beside the stop, `mood` the colour of the space around it (both "r,g,b"), `size` the title size.
 * The worlds themselves, in the same order, are in ride.js.
 */
export type Stop = {
  name: string;
  tab?: string;
  role?: string;
  text: string;
  size: number;
  tint: string;
  mood: string;
  facts?: [title: string, detail: string][];
  /** Smaller projects: name, repository, height of its star. */
  repos?: [name: string, repo: string, y: number][];
};

export const stops: Stop[] = [
  {
    name: "HCMC Open University",
    tab: "Open University",
    role: "Computer Science",
    text: "Where it started: *five projects* along the way, and now my *final year.*",
    size: 5.7,
    tint: "255,176,170",
    mood: "150,52,78",
    repos: [
      ["Restaurant", "ziu222/Restaurant_django", 40],
      ["Music", "ziu222/react-music-web", 16],
      ["SignBridge", "thuttat/signbridge", 32],
      ["Puzzle", "ziu222/Sliding-puzzle", 12],
      ["DeepChess", "ziu222/DeepChessRL", 44],
    ],
  },
  {
    name: "MindX",
    role: "Full-stack Web course",
    text: "Where I built my *product skills.*",
    size: 9,
    tint: "214,204,220",
    mood: "104,92,122",
  },
  {
    name: "MedBook",
    role: "Led as PM",
    text: "A *hospital appointment platform* for Military Hospital 175.",
    size: 8,
    tint: "140,196,255",
    mood: "38,78,150",
    facts: [
      ["Team of three", "Led it, and built frontend and backend"],
      ["Find, book, pay", "By specialty and open slot, paid with VNPAY"],
      ["Serverless on AWS", "FastAPI on Lambda, automatic reminders"],
    ],
  },
  {
    name: "Dishcover",
    role: "Graduation project, September 2026",
    text: "Starts from *what is already in your fridge* and works back to the recipe.",
    size: 7.1,
    tint: "255,158,190",
    mood: "146,44,96",
    facts: [
      ["8 microservices", "Spring Boot, live on AWS"],
      ["RAG chatbot", "Vietnamese answers, real recipes only"],
      ["Vision AI", "Recognises ingredients from a photo"],
    ],
  },
  {
    name: "Atlas",
    role: "AI support chatbot for online shops",
    text: "Answers shoppers *on its own,* but only once it has *proved it can.*",
    size: 10,
    tint: "150,214,232",
    mood: "34,92,128",
    facts: [
      ["At most 2% wrong to go live", "Judged against 30+ staff replies per topic"],
      ["13 checks before it sends", "If one fails, a person answers instead"],
      ["Chats become orders", "Website, Messenger and Zalo in one inbox"],
    ],
  },
  {
    name: "SCTV",
    role: "Software Engineer Intern, October to December 2026",
    text: "Moved a legacy cable TV portal to a *clean architecture* and a new *design system.*",
    size: 10,
    tint: "255,196,160",
    mood: "225,112,92",
    facts: [
      ["Four-layer architecture", "API, Application, Domain, Infrastructure"],
      ["Rules that enforce themselves", "Tests block inline SQL and unsafe deletes"],
      ["WordPress-style editor", "Two editors can't overwrite each other"],
    ],
  },
];

/** The last view, a sunrise over a new world. It is the page's contact section. */
export const contact: Stop = {
  name: "Open to new opportunities",
  text: "I just finished my internship at SCTV. I am always happy to talk about projects, collaboration and future opportunities.",
  size: 5.8,
  tint: "255,190,204",
  mood: "96,40,88",
};
