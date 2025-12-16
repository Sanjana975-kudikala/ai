// backend/server.js
import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";
import mammoth from "mammoth";
import { GoogleGenerativeAI } from "@google/generative-ai";

// Models
import User from "./models/User.js";
import Resume from "./models/Resume.js";
import InterviewSession from "./models/InterviewSession.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// ---------- FIX __dirname ----------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------- SERVE FRONTEND ----------
app.use(express.static(path.join(__dirname, "../project")));

// ---------- DATABASE ----------
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB connected"))
  .catch((err) => console.error("❌ Mongo error:", err));

/* ======================================================
   GEMINI SETUP
====================================================== */
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

/* ======================================================
   AUTH ROUTES
====================================================== */

app.post("/signup", async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (await User.findOne({ email })) {
      return res.status(400).json({ message: "Email already registered" });
    }

    const hashed = await bcrypt.hash(password, 10);
    await User.create({ username, email, password: hashed });

    res.status(201).json({ message: "Signup successful" });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
});

app.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    res.json({
      message: "Login successful",
      user: { username: user.username, email: user.email },
    });
  } catch {
    res.status(500).json({ message: "Server error" });
  }
});

/* ======================================================
   RESUME UPLOAD (DOCX ONLY)
====================================================== */

const upload = multer({ storage: multer.memoryStorage() });

app.post("/upload-resume", upload.single("resume"), async (req, res) => {
  try {
    const file = req.file;
    const { username, email } = req.body;

    if (!file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    if (
      file.mimetype !==
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      return res.status(400).json({
        message: "Only DOCX resumes are supported currently",
      });
    }

    const result = await mammoth.extractRawText({ buffer: file.buffer });
    const textContent = result.value || "";

    const skills =
      textContent.match(/skills?:\s*(.*)/i)?.[1]?.split(/,|\n/) || [];

    await Resume.deleteMany({ email });

    const resume = await Resume.create({
      username,
      email,
      fileName: file.originalname,
      extracted: {
        skills: skills.map((s) => s.trim()).filter(Boolean),
      },
    });

    res.json({
      message: "Resume uploaded successfully",
      extracted: resume.extracted,
    });
  } catch {
    res.status(500).json({ message: "Resume processing failed" });
  }
});

/* ======================================================
   DASHBOARD
====================================================== */

app.post("/save-session", async (req, res) => {
  const { email, score } = req.body;
  await InterviewSession.create({ email, score });
  res.json({ message: "Session saved" });
});

app.get("/dashboard-stats", async (req, res) => {
  const { email } = req.query;
  const sessions = await InterviewSession.find({ email });

  const scores = sessions.map((s) => s.score).filter(Boolean);

  res.json({
    totalSessions: sessions.length,
    bestScore: scores.length ? Math.max(...scores) : null,
    streak: sessions.length,
  });
});

/* ======================================================
   AI INTERVIEW (GEMINI)
====================================================== */

app.post("/start-interview", async (req, res) => {
  try {
    const { email, company, role, level } = req.body;

    const resume = await Resume.findOne({ email }).sort({ createdAt: -1 });
    if (!resume) {
      return res.status(400).json({ message: "Upload resume first" });
    }

    const model = genAI.getGenerativeModel({
      model: "gemini-1.5-flash",
    });

    const prompt = `
You are a professional interview panelist.

Interview type: ${level || "General"}
Company: ${company}
Role: ${role}
Candidate skills: ${resume.extracted.skills.join(", ")}

Start a REAL interview.
Ask ONE clear, professional interview question.
Do not explain. Do not give answers.
`;

    const result = await model.generateContent(prompt);
    const question = result.response.text();

    res.json({ firstQuestion: question });
  } catch (err) {
    console.error("Gemini error:", err);
    res.status(500).json({ message: "AI interview failed" });
  }
});

/* ======================================================
   SERVER
====================================================== */

const PORT = process.env.PORT || 5000;
app.listen(PORT, () =>
  console.log(`🚀 Server running on http://localhost:${PORT}`)
);
