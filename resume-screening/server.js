const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");
const { OpenAI } = require("openai");
require("dotenv").config();

const app = express();
const port = 3000;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

app.use(cors());
app.use(bodyParser.json());

app.post("/generate-questions", async (req, res) => {
  const { resumeText, jdText } = req.body;

  const prompt = `You are an HR AI. Read the following resume and job description (JD) and generate 5 technical interview questions relevant to the JD and the resume.

Resume:
${resumeText}

Job Description:
${jdText}

Questions:`;

  const response = await openai.chat.completions.create({
    model: "gpt-4",
    messages: [{ role: "user", content: prompt }],
  });

  const questions = response.choices[0].message.content;
  res.json({ questions });
});

app.post("/evaluate-answer", async (req, res) => {
  const { question, answer } = req.body;

  const prompt = `Evaluate the following interview answer.

Question: ${question}
Answer: ${answer}

Give constructive feedback, suggest improvements, and rate it out of 10.`;

  const response = await openai.chat.completions.create({
    model: "gpt-4",
    messages: [{ role: "user", content: prompt }],
  });

  const feedback = response.choices[0].message.content;
  res.json({ feedback });
});

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
