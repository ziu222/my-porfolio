import { List, Sparkle, X } from "@phosphor-icons/react";
import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties, MouseEvent } from "react";

import { ScrollScrub } from "@/components/scroll-scrub/scroll-scrub";
import { ambient } from "@/lib/ambient";
import { asset } from "@/lib/asset";
import { readMotion, writeMotion, type MotionMode } from "@/lib/motion";
import { warmUp } from "@/lib/warm-up";
import { scrollScrubScenes, scrollScrubTheme } from "@/scroll-scrub-scenes";

import { BlackHole } from "./black-hole";
import { CrewBadge } from "./crew-badge";
import { FactMeteors } from "./fact-meteors";
import { GalaxyHero } from "./galaxy-hero";
import { Journey } from "./journey/journey";
import { Loader } from "./loader";
import { MusicPlayer } from "./music-player";
import { NovaCompanion, novaCue } from "./nova-companion";
import { SecondSky } from "./second-sky/second-sky";
import { SkillShelf, SkillsSky, type SkillGroup } from "./skills-sky/skills-sky";
import { sparkBurst } from "./sparks";
import { Terminal } from "./terminal";
import { useHeroSnap } from "./use-hero-snap";
import { ProjectMap, type Project } from "./project-map";
import { Starfield } from "./starfield";
import "./nghia.css";

// what waits further down, in the order the visitor meets it
const AHEAD = [
  () => import("./journey/ride"),
  ...["earth", "mist", "moon", "medbook", "dishcover", "atlas", "sun", "dusk", "dawn"].map((n) =>
    asset("journey", `${n}.webp`),
  ),
  () => import("./second-sky/film"),
  ...["day.webp", "night.webp", "relief-a.webp", "relief-b.webp", "cloud.webp", "wind.png", "sky-clouds.webp", "throne.png", "cameo.png"].map((f) =>
    asset("film", f),
  ),
];

const noSubscribe = () => () => {};

/** The section links on a phone, where the bar has no room for them. */
function NavMenu({ motion, onMotion }: { motion: MotionMode | null; onMotion: () => void }) {
  const [open, setOpen] = useState(false);
  const playing = useSyncExternalStore(ambient.subscribe, ambient.isPlaying, () => false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const close = () => setOpen(false);
  return (
    <div className="ng-menu" ref={box}>
      <button type="button" className="ng-menu-btn" aria-expanded={open} aria-label="Menu" onClick={() => setOpen((o) => !o)}>
        {open ? <X size={20} weight="bold" /> : <List size={20} weight="bold" />}
      </button>
      {open ? (
        <nav className="ng-menu-sheet" aria-label="Sections">
          <a href="#projects" onClick={close}>Projects</a>
          <a href="#skills" onClick={close}>Skills</a>
          <a href="#about" onClick={close}>About</a>
          <a href="#journey" onClick={close}>Journey</a>
          <button type="button" onClick={() => ambient.toggle()} aria-pressed={playing}>
            Music <span>{playing ? "On" : "Off"}</span>
          </button>
          <button type="button" onClick={() => { close(); onMotion(); }} aria-pressed={motion === "full"}>
            Motion <span>{motion === "full" ? "On" : "Off"}</span>
          </button>
        </nav>
      ) : null}
    </div>
  );
}

/** Headline whose words rise in one by one when its reveal container enters. */
function Words({ text }: { text: string }) {
  // the space sits outside the inline-block span, where it doesn't collapse
  return text.split(" ").map((w, i) => (
    <Fragment key={i}>
      {i > 0 ? " " : null}
      <span className="ng-w" style={{ "--i": i } as CSSProperties}>{w}</span>
    </Fragment>
  ));
}

// Order matters: it is the planet order on the star map (BODIES in project-map.tsx follows it).
const projects: Project[] = [
  {
    id: "dishcover",
    title: "Dishcover",
    short: "Dishcover",
    category: "Graduation project",
    summary:
      "An AI-powered smart fridge and recipe recommender that works backwards from the ingredients you already have. Eight Spring Boot microservices behind an API gateway rank recipes by ingredient coverage, expiry urgency and dietary goals, with a Vietnamese RAG chatbot, Vision AI ingredient recognition and Kafka-driven expiry alerts.",
    meta: [
      { label: "Finished", value: "September 2026" },
      { label: "Architecture", value: "8 microservices" },
      { label: "Status", value: "Live demo" },
    ],
    stack: ["Java", "Spring Boot", "Spring AI", "React", "TypeScript", "PostgreSQL", "pgvector", "MongoDB", "Kafka", "Terraform", "AWS ECS"],
    img: "/assets/img/shot-dishcover.webp",
    alt: "Home page of the Dishcover live demo",
    links: [
      { label: "Live demo", href: "https://www.dishcover.online" },
      { label: "Source code", href: "https://github.com/ziu222/Dishcover" },
    ],
    study: {
      role: "Solo project, built end to end: backend, frontend, AI and infrastructure.",
      problem:
        "Recipe apps start from a dish and send you shopping. Dishcover works the other way round: it starts from what is already in your fridge and puts the ingredients that are about to expire first, to cut food waste.",
      built: [
        "Eight Spring Boot services behind a Spring Cloud Gateway with central JWT checks, one database schema per service, and Kafka only where it pays off: expiry alerts.",
        "A matching engine that ranks 153 seeded recipes through six scoring rules: ingredient overlap, essential-ingredient weight, an expiry bonus, calorie goal, dietary tags and a hard allergy filter.",
        "A Vietnamese RAG chatbot with four-step hybrid retrieval (ingredients, dish name, category, then pgvector search) that only ever suggests recipes that exist in the database.",
        "Vision AI ingredient recognition with a confirm step before anything is saved, and circuit breakers with useful fallbacks on every AI call, so a failing model never leaves a blank screen.",
      ],
      result: [
        "Live at dishcover.online on AWS ECS Fargate, RDS and CloudFront, all managed with Terraform.",
        "Ten screens, from sign-up with an email OTP to the chatbot.",
        "The infrastructure can be switched off between demos without losing data.",
      ],
      arch: [
        { title: "Client", parts: ["React + TypeScript SPA", "S3 + CloudFront"] },
        { title: "Edge", parts: ["Spring Cloud Gateway", "JWT auth"] },
        { title: "Services", parts: ["User", "Inventory", "Recipe", "Matching", "RAG chatbot", "Image recognition", "Notification"] },
        { title: "Data", parts: ["PostgreSQL + pgvector", "MongoDB", "Kafka"] },
        { title: "External", parts: ["LLM + embeddings", "OpenAI Vision", "Cloudinary", "SMTP email"] },
      ],
    },
  },
  {
    id: "sctv",
    title: "SCTV Portal",
    short: "SCTV Portal",
    category: "Internship project",
    summary:
      "The customer self-service portal for SCTV cable TV and internet customers, rebuilt on .NET 10 and React, with a new publishing module for news. Internship project, not yet in production.",
    meta: [
      { label: "Role", value: "Software Engineer Intern" },
      { label: "Period", value: "Oct to Dec 2026" },
      { label: "Status", value: "Not yet in production" },
    ],
    stack: ["C#", ".NET", "React", "TypeScript", "SQL Server", "Tailwind CSS", "Dapper", "TanStack Query"],
    img: "/assets/img/shot-sctv.webp",
    alt: "Overview page of the SCTV portal with the balance due and active services, demo data",
    study: {
      role: "Software Engineer Intern at SCTV Online.",
      problem:
        "The old portal worked, but it was hard to change safely. It was an ASP.NET MVC app with web and mobile logic duplicated, and its invoice PDFs relied on a library that could not load on modern .NET.",
      built: [
        "A .NET 10 Web API with 99 endpoints and a React 19 frontend for bills, payments, e-invoices and loyalty. I traced each legacy feature from view to stored procedure, wrote up the findings for my mentor, then moved the features over one group at a time.",
        "A news publishing module the old site never had: a Tiptap block editor with review comments, version history, scheduled publishing, and approval by someone other than the author.",
        "Protection against lost edits: each save sends the version it started from (If-Match), and a stale one gets HTTP 409. Drafts autosave separately, so an autosave never raises a false conflict.",
        "Invoice PDFs on Apache FOP 2.9 running through IKVM 8, with the existing XSLT templates kept.",
        "A development-only demo mode that swaps databases and partner APIs for in-memory data, so the portal runs without a VPN.",
      ],
      result: [
        "1,262 backend tests and 789 frontend tests passing on 24 December 2026.",
        "Architecture tests fail when someone writes inline SQL: data access goes through stored procedures only.",
        "Not yet in production. Account flows and the article workflow ran against the internship database; billing, invoices, payments and loyalty still need integration testing with the company's systems.",
      ],
      shots: [
        { img: "/assets/img/sctv-billing.webp", alt: "Billing lookup with a table of monthly charges", title: "Billing", text: "Charges, payments and the balance due, up to three months at a time. All screens show demo data." },
        { img: "/assets/img/sctv-review.webp", alt: "Article editor with a comment panel on the right", title: "Article editor", text: "A reviewer's comment stays attached to the paragraph it is about." },
        { img: "/assets/img/sctv-layout.webp", alt: "News page layout editor with a live preview", title: "Layout editor", text: "Editors reorder or hide blocks. The preview uses the same components as the public page." },
        { img: "/assets/img/sctv-news.webp", alt: "Public news page with a featured story", title: "Public news page", text: "A featured story, the latest posts and one strip per category." },
      ],
      arch: [
        { title: "React", parts: ["Feature folders", "TanStack Query", "Shared API client"] },
        { title: "Endpoint", parts: ["One class per route", "Permission check"] },
        { title: "Use case", parts: ["Business rules"] },
        { title: "Repository", parts: ["Dapper", "Typed SQL parameters"] },
        { title: "SQL Server", parts: ["Stored procedures only"] },
      ],
    },
  },
  {
    id: "atlas",
    title: "Atlas",
    short: "Atlas",
    category: "AI support platform",
    summary:
      "A customer support platform where the AI agent earns its autonomy. It drafts in the background, then suggests replies to staff, and only answers customers alone on topics where it has proven reliable.",
    meta: [
      { label: "Role", value: "Sole developer" },
      { label: "Type", value: "Personal project" },
      { label: "Version", value: "1.5.0" },
    ],
    stack: ["Python", "FastAPI", "PostgreSQL", "Redis", "React", "TypeScript", "Tailwind CSS", "Vite", "Docker", "Terraform", "Claude and OpenAI"],
    img: "/assets/img/shot-atlas.webp",
    alt: "Atlas banner: a titan holding up a glass globe with a chat typing indicator",
    links: [{ label: "Source code", href: "https://github.com/ziu222/assistance-chatbot" }],
    study: {
      role: "Sole developer: product, backend, frontend, evaluation and infrastructure.",
      problem:
        "Shops want AI to answer customers, but one wrong price or invented policy costs them trust. Atlas makes the bot prove itself on each topic before it may speak, and takes that permission back when it slips.",
      built: [
        "A trust ladder of four modes: Manual, Shadow, Learning and Autopilot. In Shadow the agent drafts blind and a judge compares each draft with the staff reply; a topic needs at least 30 such pairs before it can move up.",
        "A send gate that fails closed: every automatic reply has to pass an ordered list of fixed rules, and a blocked draft goes to staff instead of the customer.",
        "One inbox for the website widget, Facebook Messenger and Zalo, with live updates, each shop's data kept apart, and order collection inside the chat.",
        "Failover between Claude and OpenAI models. A draft from the backup model is never sent without a person.",
      ],
      result: [
        "Topics that start failing after launch drop back to Learning on their own.",
        "Architecture rules are enforced by tests: the agent code cannot send messages, only write drafts.",
        "Runs with Docker Compose, with Terraform for AWS and CI, CodeQL and security scans on GitHub.",
      ],
      arch: [
        { title: "Channels", parts: ["Website widget", "Messenger", "Zalo"] },
        { title: "API", parts: ["FastAPI", "Live updates (SSE)", "Admin inbox in React"] },
        { title: "Workers", parts: ["Agent", "Shadow and Learning", "Outbox relay"] },
        { title: "Data", parts: ["PostgreSQL", "Redis pub/sub"] },
        { title: "Models", parts: ["Claude", "OpenAI"] },
      ],
    },
  },
  {
    id: "signbridge",
    title: "SignBridge",
    short: "SignBridge",
    category: "Team product",
    summary:
      "An app for practising Vietnamese Sign Language in front of the phone camera. I built the recognition, from signing data to a model that runs on the device. SVOU Startup 2026 semifinalist.",
    meta: [
      { label: "Role", value: "Sign recognition" },
      { label: "Team", value: "4 people" },
      { label: "Status", value: "Live demo" },
    ],
    stack: ["Python", "MediaPipe", "React", "TypeScript", "Vite", "FastAPI", "PostgreSQL", "Capacitor"],
    img: "/assets/img/shot-signbridge.webp",
    alt: "SignBridge website with the app's home screen on a phone",
    links: [
      { label: "Live demo", href: "https://app.signbridge.id.vn/home" },
      { label: "Source code", href: "https://github.com/thuttat/signbridge" },
    ],
    study: {
      role: "Recognition in a team of four: signing data, landmark processing, model evaluation and sign-to-text integration. Teammates built the learner app, the backend and the signing avatar.",
      problem:
        "Most people have nobody to practise Vietnamese Sign Language with. SignBridge gives feedback from a phone camera, and its signing data comes from CLB Khiếm thính SOL, a Deaf community club.",
      built: [
        "The data pipeline: a sign registry with stable IDs, landmark extraction with MediaPipe, and a quality gate that filters unusable clips.",
        "Baseline training and evaluation, with every model version pinned by checksum so the app refuses a mismatched file.",
        "The recognition engine in the app: the Python pipeline ported to TypeScript, with an explicit unknown state when it is not sure.",
        "A fix for hands that drop out of tracking: filling the gaps raised an experimental model from 16.8% to 42.0% top-1 on 297 signs from a research dataset.",
      ],
      result: [
        "Recognition runs fully on the device, so practice video is not uploaded.",
        "Still a prototype: 131 signs with one to three clips each, and not yet proven on independent signers.",
        "The team reached the SVOU Startup 2026 semifinal.",
      ],
      arch: [
        { title: "Camera", parts: ["Phone browser", "Android app"] },
        { title: "On the device", parts: ["MediaPipe landmarks", "Feature window", "Sign classifier"] },
        { title: "App", parts: ["React + TypeScript", "Dictionary and flashcards"] },
        { title: "Backend", parts: ["FastAPI", "PostgreSQL"] },
      ],
    },
  },
  {
    id: "medbook",
    title: "MedBook",
    short: "MedBook",
    category: "Team product",
    summary:
      "A medical appointment booking platform for Military Hospital 175: find doctors by specialty, check open slots, book and pay through VNPAY, with automatic appointment reminders. I led the project as PM in a team of three and worked on the frontend, backend and docs.",
    meta: [
      { label: "Role", value: "PM, full-stack" },
      { label: "Team", value: "3 people" },
      { label: "Backend", value: "FastAPI on AWS Lambda" },
    ],
    stack: ["React", "TypeScript", "Vite", "FastAPI", "AWS Lambda", "AWS Cognito", "PostgreSQL", "VNPAY", "Terraform"],
    img: "/assets/img/shot-medbook.webp",
    alt: "MedBook home page",
    links: [{ label: "Source code", href: "https://github.com/ziu222/medbook" }],
    study: {
      role: "Project manager in a team of three, and hands-on across the frontend, backend and documentation.",
      problem:
        "Patients at Military Hospital 175 needed to find a doctor by specialty, book an open slot and pay for it online, instead of calling or queuing at the counter.",
      built: [
        "Ran the project as PM: scope, task breakdown and delivery for the Software Project Management course.",
        "The web frontend in React, TypeScript and Vite: doctor search by specialty, slot booking, VNPAY checkout, cancellations and the patient account.",
        "Work on the FastAPI backend on AWS Lambda, with modules for appointments, cancellations, doctors, users and VNPAY payments, and sign-in handled by AWS Cognito rather than our own password code.",
        "The project documentation.",
      ],
      result: [
        "Built for the Software Project Management course.",
        "Fully serverless on AWS: API Gateway, Lambda, RDS PostgreSQL, Cognito, and SES with EventBridge for automatic reminders, all in Terraform.",
      ],
      arch: [
        { title: "Client", parts: ["React + TypeScript SPA"] },
        { title: "API", parts: ["API Gateway", "FastAPI on Lambda"] },
        { title: "Data and auth", parts: ["RDS PostgreSQL", "AWS Cognito"] },
        { title: "Services", parts: ["VNPAY payments", "SES + EventBridge reminders"] },
      ],
    },
  },
  {
    id: "optilink",
    title: "OptiLink",
    short: "OptiLink",
    category: "Full-stack product",
    summary:
      "An all-in-one link management platform on the MERN stack: smart URL shortening, bio pages and QR codes in a single workspace.",
    meta: [
      { label: "Type", value: "Web product" },
      { label: "Stack", value: "MERN" },
      { label: "Status", value: "Live demo" },
    ],
    stack: ["MongoDB", "Express", "React", "Node.js"],
    img: "/assets/img/shot-optilink.webp",
    alt: "OptiLink home page with a URL being shortened",
    links: [
      { label: "Live demo", href: "https://opti-link-mu.vercel.app" },
      { label: "Source code", href: "https://github.com/ziu222/OptiLink" },
    ],
  },
  {
    id: "typetrace",
    title: "TypeTrace",
    short: "TypeTrace",
    category: "Team product",
    summary:
      "A typing trainer for Vietnamese and English. In the team I worked mainly on the games: live 1v1 ranked matches, falling-word rain, word chain against a bot, and the tutorial.",
    meta: [
      { label: "Type", value: "Team project" },
      { label: "Role", value: "Full-stack, games" },
      { label: "Stack", value: "MERN" },
    ],
    stack: ["React", "TypeScript", "Node.js", "Express", "MongoDB", "Tailwind CSS", "Vite"],
    img: "/assets/img/shot-typetrace.webp",
    alt: "TypeTrace typing test with a Vietnamese sentence",
    links: [{ label: "Source code", href: "https://github.com/ziu222/TypeTrace" }],
  },
  {
    id: "music",
    title: "React Music Web",
    short: "Music Web",
    category: "Personal project",
    summary:
      "A music streaming app that runs entirely on React and Supabase with no dedicated server. The database has 19 tables, fine-grained RBAC through Row Level Security, and offline-first sync.",
    meta: [
      { label: "Type", value: "Personal project" },
      { label: "Role", value: "Sole developer" },
      { label: "Database", value: "19 tables" },
    ],
    stack: ["React", "Supabase", "PostgreSQL", "RBAC"],
    img: "/assets/img/photo-music.webp",
    alt: "A hand placing a turntable needle on a vinyl record",
    links: [{ label: "Source code", href: "https://github.com/ziu222/react-music-web" }],
    study: {
      role: "Sole developer.",
      problem:
        "A Spotify-style product with three kinds of user, listeners, artists and admins, each with their own workspace, without running a backend server of its own.",
      built: [
        "The listener app: a persistent player with queue, shuffle, repeat and lyrics; a library of liked songs, playlists, albums and follows; and back and forward history across pages.",
        "An Artist Studio for submitting songs, saving drafts and reading analytics, and an Admin Console for reviewing submissions, moderating the catalog, broadcasting notifications and auditing changes.",
        "Supabase for auth, storage and realtime updates, with a localStorage-first mode so the whole UI keeps working without a connection.",
      ],
      result: [
        "Runs with or without a Supabase project behind it.",
        "End-to-end tests with Playwright for the listener, artist and admin roles.",
      ],
      arch: [
        { title: "Client", parts: ["React 19 + Vite", "localStorage cache"] },
        { title: "Supabase", parts: ["Auth", "PostgreSQL + RLS", "Storage", "Realtime"] },
      ],
    },
  },
  {
    id: "codegym",
    title: "CodeGym Course Management System",
    short: "CodeGym",
    category: "System design",
    summary:
      "Analysis and design of a course management system for a programming school, including a functional decomposition diagram, level 0 and level 1 data flow diagrams, a 19-entity ERD and the relational schema.",
    meta: [
      { label: "Type", value: "System analysis and design" },
      { label: "Team", value: "4 people" },
      { label: "Deliverables", value: "DFD, 19-entity ERD" },
    ],
    stack: ["DFD", "ERD", "Database design"],
    img: "/assets/img/photo-codegym.webp",
    alt: "Illustration of a database schema",
  },
  {
    id: "vsl",
    title: "Vietnamese Sign Language Dataset",
    short: "VSL Dataset",
    category: "NLP data",
    summary:
      "A dataset mapping standard Vietnamese sentences to Vietnamese Sign Language syntax, used to train a sentence conversion model. It covers affirmative, negative and interrogative sentences.",
    meta: [
      { label: "Type", value: "Team project" },
      { label: "Field", value: "Natural language processing" },
      { label: "Goal", value: "Support the Deaf community" },
    ],
    stack: ["Data collection", "NLP", "Data normalization"],
    img: "/assets/img/photo-vsl.webp",
    alt: "A sign language interpreter at work",
  },
  {
    id: "deepchess",
    title: "DeepChessRL",
    short: "DeepChessRL",
    category: "AI course project",
    summary:
      "A chess environment for training reinforcement learning agents, with a PPO agent measured against heuristic and Stockfish opponents and a Pygame board for playing against them.",
    meta: [
      { label: "Type", value: "Team course project" },
      { label: "Field", value: "Reinforcement learning" },
      { label: "Agents", value: "PPO, heuristic, Stockfish" },
    ],
    stack: ["Python", "Reinforcement learning", "PPO", "python-chess", "Pygame"],
    links: [{ label: "Source code", href: "https://github.com/ziu222/DeepChessRL" }],
  },
  {
    id: "restaurant",
    title: "Restaurant Ordering App",
    short: "Restaurant",
    category: "Mobile + API course project",
    summary:
      "A restaurant ordering system with a React Native mobile app and a Django REST API. Customers browse and compare dishes and order from a cart; chefs manage their dishes and incoming orders; admins follow orders and statistics.",
    meta: [
      { label: "Type", value: "Team course project" },
      { label: "Clients", value: "Mobile app" },
      { label: "Roles", value: "Customer, chef, admin" },
    ],
    stack: ["Django", "Django REST", "Python", "React Native"],
    links: [{ label: "Source code", href: "https://github.com/ziu222/Restaurant_django" }],
  },
  {
    id: "puzzle",
    title: "Sliding Puzzle Solver",
    short: "Sliding Puzzle",
    category: "Algorithms",
    summary:
      "A 3x4 sliding tile puzzle in the browser with an A* solver using the Manhattan distance heuristic. The optimal solution can be played back step by step on the same board you play with the keyboard.",
    meta: [
      { label: "Type", value: "Personal project" },
      { label: "Algorithm", value: "A* search" },
      { label: "Heuristic", value: "Manhattan distance" },
    ],
    stack: ["JavaScript", "A* search", "HTML", "CSS"],
    links: [{ label: "Source code", href: "https://github.com/ziu222/Sliding-puzzle" }],
  },
];


const stackGroups: SkillGroup[] = [
  {
    id: "front",
    title: "Frontend",
    items: [
      { name: "React" },
      { name: "TypeScript" },
      { name: "JavaScript" },
      { name: "Tailwind CSS" },
      { name: "Vite" },
    ],
  },
  {
    id: "back",
    title: "Backend",
    items: [
      { name: "Java" },
      { name: "Spring Boot" },
      { name: "Spring AI" },
      { name: "C#" },
      { name: ".NET" },
      { name: "Node.js" },
      { name: "FastAPI" },
      { name: "Python" },
      { name: "Kafka" },
    ],
  },
  {
    id: "data",
    title: "Databases",
    items: [
      { name: "PostgreSQL" },
      { name: "pgvector" },
      { name: "Supabase" },
      { name: "MongoDB" },
      { name: "SQL Server" },
    ],
  },
  {
    id: "cloud",
    title: "Cloud and tooling",
    items: [
      { name: "Docker" },
      { name: "AWS Lambda" },
      { name: "AWS Cognito" },
      { name: "Git" },
      { name: "GitHub" },
      { name: "Jira" },
      { name: "Terraform" },
    ],
  },
];

const launchBurst = (e: MouseEvent<HTMLAnchorElement>) => {
  const r = e.currentTarget.getBoundingClientRect();
  sparkBurst(r.left + r.width / 2, r.top, { launch: true });
};

function useReveal() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!("IntersectionObserver" in window)) {
      els.forEach((el) => { el.dataset.in = ""; });
      return;
    }
    // Two-way: fades in on entry and back out on exit, rising from whichever edge it left by.
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          // an attribute, not a class: React rewrites className on re-render (e.g. group hover) and would wipe it
          el.toggleAttribute("data-in", entry.isIntersecting);
          if (!entry.isIntersecting) el.dataset.side = entry.boundingClientRect.top < 0 ? "above" : "below";
        }
      },
      { rootMargin: "-6% 0px -12% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

export function NghiaPage() {
  useReveal();
  useHeroSnap("#projects", ".ng-map");
  const [tech, setTechState] = useState<string | null>(null);
  const setTech = useCallback((t: string | null) => {
    setTechState(t);
    if (t) novaCue({ mood: "starry", say: `${t}. Its projects opened right below it; pick a planet to fly there.` });
  }, []);
  // null until mounted: the server can't know the visitor's preference
  const initialMotion = useSyncExternalStore(noSubscribe, readMotion, () => null);
  const [picked, setPicked] = useState<MotionMode | null>(null);
  const motion = picked ?? initialMotion;
  const [epoch, setEpoch] = useState(0);
  const toggleMotion = () => {
    const next = motion === "full" ? "reduce" : "full";
    writeMotion(next);
    setPicked(next);
    setEpoch((e) => e + 1);
  };

  useEffect(() => warmUp(AHEAD), []);

  return (
    <div className="ng-page">
      <Loader poster={scrollScrubScenes[0].poster} />
      {/* keyed so each canvas/engine restarts under the new motion mode */}
      <Starfield key={`sky-${epoch}`} />
      <header className="ng-nav">
        <a className="ng-brand" href="#intro">
          <img src="/assets/img/mark.png" alt="" width={30} height={30} />
          Bùi Trọng Nghĩa
        </a>
        <nav className="ng-nav-links" aria-label="Main navigation">
          <a href="#projects">Projects</a>
          <a href="#skills">Skills</a>
          <a href="#about">About</a>
        </nav>
        <button
          type="button"
          className="ng-motion"
          onClick={toggleMotion}
          aria-pressed={motion === "full"}
          aria-label="Motion effects"
          title={motion === "full" ? "Turn motion off" : "Turn motion on"}
          disabled={motion === null}
        >
          <Sparkle size={18} weight={motion === "full" ? "fill" : "regular"} />
          <span>Motion</span>
        </button>
        <NavMenu motion={motion} onMotion={toggleMotion} />
        <a className="ng-cta ng-cta--rose" href="#contact">
          Contact
        </a>
      </header>

      <main>
        <ScrollScrub key={`scrub-${epoch}`} scenes={scrollScrubScenes} theme={scrollScrubTheme} />
        <GalaxyHero key={`galaxy-${epoch}`} />
        <div className="ng-horizon" aria-hidden="true"><span className="ng-horizon-glint" /></div>

        <section className="ng-section" id="projects" aria-labelledby="projects-title">
          <div className="ng-wrap">
            <div className="ng-head" data-reveal>
              <p className="ng-index">01 / Projects</p>
              <h2 className="ng-h2" id="projects-title"><Words text="Featured projects" /></h2>
              <p className="ng-lede">Projects I have helped build, spanning user interfaces, backend architecture and system analysis and design.</p>
            </div>

            <ProjectMap key={`map-${epoch}`} projects={projects} />
          </div>
        </section>

        <section className="ng-section ng-skills" id="skills" aria-labelledby="skills-title">
          <div className="ng-wrap">
            <SkillsSky
              key={`skysky-${epoch}`}
              head={<>
                <p className="ng-index">02 / Skills</p>
                <h2 className="ng-h2" id="skills-title"><Words text="Technical skills" /></h2>
              </>}
            />
            <p className="ng-lede ng-skills-lede">Technologies I have used in real projects. The brighter the star, the more projects use it. Pick one to see where it went to work.</p>
            <SkillShelf groups={stackGroups} projects={projects} tech={tech} onTech={setTech} />
          </div>
        </section>

        <section className="ng-section" id="about" aria-labelledby="about-title">
          <span className="ng-beam ng-beam--section" aria-hidden="true" />
          <div className="ng-wrap">
            <div className="ng-about">
              <div className="ng-head" data-reveal>
                <p className="ng-index">03 / About</p>
                <h2 className="ng-h2" id="about-title"><Words text="About me" /></h2>
                <p className="ng-lede">I am a final-year Computer Science student who just finished a Software Engineer internship at SCTV, with a solid foundation in frontend development with React. I am expanding into microservices architecture, database design and AI integration, with the goal of building complete products across both frontend and backend.</p>
              </div>
              <CrewBadge />
            </div>
          </div>
        </section>

        <Journey key={`ride-${epoch}`}>
          <a className="ng-cta ng-cta--rose" href="https://linkedin.com/in/btn2812" target="_blank" rel="noreferrer" onClick={launchBurst}>Connect on LinkedIn</a>
          <a className="ng-cta ng-cta--ghost" href="https://github.com/ziu222" target="_blank" rel="noreferrer" onClick={launchBurst}>GitHub</a>
        </Journey>

        <SecondSky key={`film-${epoch}`} />
      </main>

      <FactMeteors enabled={motion === "full"} />
      <MusicPlayer />
      <NovaCompanion />
      <Terminal projects={projects} skills={stackGroups} />

      <footer className="ng-footer">
        <p>© 2026 Bùi Trọng Nghĩa</p>
        <p>
          <button type="button" className="ng-term-open" onClick={() => window.dispatchEvent(new Event("ng:terminal"))}>
            Open the terminal
          </button>{" "}
          or press <kbd>~</kbd> anywhere
        </p>
        <details className="ng-credits-box">
        <summary>Credits</summary>
        <p className="ng-credits">
          Images from Wikimedia Commons:{" "}
          <a href="https://commons.wikimedia.org/wiki/File:Vegetables_on_Cutting_Board.jpg" target="_blank" rel="noreferrer">vegetables (CC0)</a>,{" "}
          <a href="https://commons.wikimedia.org/wiki/File:Close-up_of_a_woman_putting_a_turntable_needle_on_the_vinyl.jpg" target="_blank" rel="noreferrer">vinyl record, Shixart1985 (CC BY 2.0)</a>,{" "}
          <a href="https://commons.wikimedia.org/wiki/File:MediaWiki_1.10_database_schema.png" target="_blank" rel="noreferrer">database schema (CC BY-SA 3.0)</a>,{" "}
          <a href="https://commons.wikimedia.org/wiki/File:Ghanaian_sign_language_interpreter_working_at_University_of_Education_Winneba.jpg" target="_blank" rel="noreferrer">sign language interpreter (CC BY-SA 4.0)</a>. Technology logos: Simple Icons.
        </p>
        <p className="ng-credits">
          Night sky: constellation figures by Johan Meuris and lines from{" "}
          <a href="https://github.com/Stellarium/stellarium-skycultures" target="_blank" rel="noreferrer">Stellarium</a>{" "}
          (figures recoloured, <a href="https://artlibre.org/licence/lal/en/" target="_blank" rel="noreferrer">Free Art License 1.3</a>; lines CC BY-SA), star data from{" "}
          <a href="https://github.com/ofrohn/d3-celestial" target="_blank" rel="noreferrer">d3-celestial, Olaf Frohn (BSD 3-Clause)</a>. Earth and Moon in the journey:{" "}
          <a href="https://github.com/vasturiano/three-globe" target="_blank" rel="noreferrer">three-globe (MIT)</a>, from NASA imagery.
        </p>
        </details>
      </footer>
      <BlackHole key={`hole-${epoch}`} />
    </div>
  );
}
