// backend/models/InterviewSession.js
import mongoose from "mongoose";

const interviewSessionSchema = new mongoose.Schema({
  email: { type: String, required: true },        // which user
  score: { type: Number, default: null },         // 0–100, or whatever you decide
  createdAt: { type: Date, default: Date.now },   // when the practice happened
});

export default mongoose.model("InterviewSession", interviewSessionSchema);
