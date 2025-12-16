// backend/models/Resume.js
import mongoose from "mongoose";

const resumeSchema = new mongoose.Schema({
  username: String,
  email: { type: String, required: true },
  fileName: String,
  fileData: Buffer, // optional: if you want to store binary
  extracted: {
    skills: [String],
    education: String,
    experience: String,
  },
  uploadedAt: { type: Date, default: Date.now },
});

export default mongoose.model("Resume", resumeSchema);
