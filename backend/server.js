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
import fetch from "node-fetch";
import { createRequire } from "module";

// ✅ FIX: Load CommonJS module properly
const require = createRequire(import.meta.url);
const pdfParseLib = require("pdf-parse");

const pdf =
  typeof pdfParseLib === "function"
    ? pdfParseLib
    : pdfParseLib.default || pdfParseLib.pdf;

// Models
import User from "./models/User.js";
import Resume from "./models/Resume.js";
import InterviewSession from "./models/InterviewSession.js";
import Activity from "./models/Activity.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Fix __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Serve frontend
app.use(express.static(path.join(__dirname, "../project")));

// Serve uploaded profile images
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// MongoDB
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB connected"))
  .catch((err) => console.error("❌ Mongo error:", err));

/* ================= OPENROUTER HELPER ================= */

async function callOpenRouter(prompt) {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:5000",
      "X-Title": "JobAI Project"
    },
    body: JSON.stringify({
      model: "openai/gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
      max_tokens: 800
    })
  });

  const data = await response.json();

  if (!response.ok) {
    console.error("OpenRouter error:", data);
    throw new Error("OpenRouter request failed");
  }

  return data.choices[0].message.content;
}

/* ================= AUTH ================= */

app.post("/signup", async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (await User.findOne({ email }))
      return res.status(400).json({ message: "Email already registered" });

    const hashed = await bcrypt.hash(password, 10);
    await User.create({ username, email, password: hashed });

    res.status(201).json({ message: "Signup successful" });
  } catch {
    res.status(500).json({ message: "Server error" });
  }
});

app.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });

    if (!user || !(await bcrypt.compare(password, user.password)))
      return res.status(400).json({ message: "Invalid credentials" });

    res.json({
      message: "Login successful",
      user: { username: user.username, email: user.email }
    });
  } catch {
    res.status(500).json({ message: "Server error" });
  }
});

/* ================= RESUME UPLOAD ================= */

const memoryUpload = multer({ storage: multer.memoryStorage() });

app.post("/upload-resume", memoryUpload.single("resume"), async (req, res) => {
  try {
    const { username, email } = req.body;
    const file = req.file;

    if (!file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    let textContent = "";

    if (file.mimetype === "application/pdf") {
      const data = await pdf(file.buffer);
      textContent = data.text;
    } else {
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      textContent = result.value || "";
    }

    const extractionPrompt = `
Return ONLY valid JSON (no markdown, no explanation):

{
  "skills": [],
  "education": "",
  "experience": ""
}

Resume:
${textContent}
`;

    let raw = await callOpenRouter(extractionPrompt);

    let extractedData;
    try {
      raw = raw.replace(/```json|```/g, "").trim();
      extractedData = JSON.parse(raw);
    } catch (err) {
      console.error("❌ JSON parse failed:", err);
      extractedData = { skills: [], education: "", experience: "" };
    }

    await Resume.deleteMany({ email });

    const resume = await Resume.create({
      username,
      email,
      fileName: file.originalname,
      extracted: extractedData
    });

    await Activity.create({ email, action: "Resume uploaded" });

    res.json({
      message: "Resume uploaded successfully",
      extracted: resume.extracted
    });
  } catch (err) {
    console.error("❌ Resume upload error:", err);
    res.status(500).json({ message: "Resume processing failed" });
  }
});

/* ================= DASHBOARD ================= */

app.get("/dashboard-stats", async (req, res) => {
  const { email } = req.query;

  try {
    const sessions = await InterviewSession.find({ email });

    const totalSessions = sessions.length;
    const bestScore = totalSessions
      ? Math.max(...sessions.map((s) => s.score ?? 0))
      : 0;

    res.json({ totalSessions, bestScore, streak: 0 });
  } catch {
    res.json({ totalSessions: 0, bestScore: 0, streak: 0 });
  }
});

app.get("/activities", async (req, res) => {
  try {
    const { email } = req.query;
    const activities = await Activity.find({ email })
      .sort({ time: -1 })
      .limit(10);

    res.json(activities);
  } catch {
    res.json([]);
  }
});

app.get("/user-profile", async (req, res) => {
  const user = await User.findOne({ email: req.query.email });
  res.json(user || {});
});

/* ================= PROFILE PHOTO ================= */

const profileStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "backend/uploads"),
  filename: (req, file, cb) =>
    cb(null, Date.now() + path.extname(file.originalname))
});

const profileUpload = multer({ storage: profileStorage });

app.post("/upload-profile", profileUpload.single("photo"), async (req, res) => {
  try {
    const { email } = req.body;
    const photoPath = "/uploads/" + req.file.filename;

    await User.updateOne({ email }, { profilePhoto: photoPath });
    await Activity.create({ email, action: "Profile photo updated" });

    res.json({ url: photoPath });
  } catch {
    res.status(500).json({ message: "Upload failed" });
  }
});

/* ================= ELIGIBILITY ================= */

app.post("/check-eligibility", async (req, res) => {
  try {
    const { email, company, role } = req.body;

    const resume = await Resume.findOne({ email });
    if (!resume) {
      return res.status(400).json({ message: "Resume not found" });
    }

    const skills = resume.extracted.skills || [];
    const education = resume.extracted.education || "";
    const experience = resume.extracted.experience || "";

    const prompt = `
You are an interview eligibility evaluator.

Candidate resume:
Skills: ${skills.join(", ")}
Education: ${education}
Experience: ${experience}

Target company: ${company}
Target role: ${role}

Return ONLY valid JSON:

{
  "matchPercentage": number,
  "eligible": true/false,
  "reason": "short explanation",
  "firstQuestion": "interview question"
}
`;

    let raw = await callOpenRouter(prompt);
    raw = raw.replace(/```json|```/g, "").trim();

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = {
        matchPercentage: 30,
        eligible: true,
        reason: "Resume matches basic role requirements.",
        firstQuestion: `Explain your experience relevant to ${role}.`
      };
    }

    res.json(parsed);
  } catch (err) {
    console.error("Eligibility error:", err);
    res.status(500).json({ message: "Eligibility check failed" });
  }
});

/* ================= INTERVIEW ================= */

app.post("/start-interview-session", async (req, res) => {
  try {
    const { email, company, role, level } = req.body;

    const resume = await Resume.findOne({ email });
    if (!resume) return res.status(400).json({ message: "Resume not found" });

    const skills = resume.extracted.skills?.join(", ") || "None";
    const education = resume.extracted.education || "Not provided";
    const experience = resume.extracted.experience || "Not provided";

    const prompt = `
You are a professional interviewer.

RULES:
- Start with a formal greeting
- Introduce yourself
- Mention the company and role
- Ask exactly ONE question
- Use the candidate resume
- Respect the selected difficulty level

Candidate Resume:
Skills: ${skills}
Education: ${education}
Experience: ${experience}

Company: ${company}
Role: ${role}
Level selected by candidate: ${level}

Begin the interview now.
`;

    const firstQuestion = (await callOpenRouter(prompt)).trim();

    const history = [
      { role: "system", content: prompt },
      { role: "assistant", content: firstQuestion }
    ];

    res.json({ firstQuestion, history });
  } catch (err) {
    console.error("Start interview error:", err);
    res.status(500).json({ message: "Failed to start interview session" });
  }
});

app.post("/continue-interview", async (req, res) => {
  try {
    const { userAnswer, history, level, email, company, role } = req.body;

    const resume = await Resume.findOne({ email });

    const skills = resume?.extracted.skills?.join(", ") || "None";
    const education = resume?.extracted.education || "Not provided";
    const experience = resume?.extracted.experience || "Not provided";

    const updatedHistory = [
      ...history,
      { role: "user", content: userAnswer }
    ];

    const prompt = `
You are continuing a realistic job interview.

Your tasks:
- Briefly acknowledge the candidate's answer
- Give short professional feedback
- Ask ONE next question
- Adjust difficulty dynamically
- Do not repeat previous questions
- End after ~6 questions using: "The interview has concluded."

Candidate Resume:
Skills: ${skills}
Education: ${education}
Experience: ${experience}

Company: ${company}
Role: ${role}
Level: ${level}

Conversation so far:
${updatedHistory.map(m => `${m.role}: ${m.content}`).join("\n")}

Return ONLY valid JSON:

{
  "feedback": "",
  "score": 0,
  "nextQuestion": ""
}
`;

    let raw = (await callOpenRouter(prompt))
      .replace(/```json|```/g, "")
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = {
        feedback: "Good attempt.",
        score: 7,
        nextQuestion: "The interview has concluded."
      };
    }

    updatedHistory.push({ role: "assistant", content: parsed.nextQuestion });

    res.json({
      feedback: parsed.feedback,
      score: parsed.score,
      nextQuestion: parsed.nextQuestion,
      history: updatedHistory
    });
  } catch (err) {
    console.error("Continue interview error:", err);
    res.status(500).json({ message: "Interview continuation failed" });
  }
});

/* ================= SERVER ================= */

const PORT = process.env.PORT || 5000;
app.listen(PORT, () =>
  console.log(`🚀 Server running on http://localhost:${PORT}`)
);
