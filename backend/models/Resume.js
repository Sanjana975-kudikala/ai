// backend/models/Resume.js
import mongoose from "mongoose";

const resumeSchema = new mongoose.Schema({
  username: {
    type: String,
    trim: true,
  },

  email: {
    type: String,
    required: true,
    index: true,
  },

  fileName: {
    type: String,
  },

  // Optional: keep for future if you decide to store file binary in DB
  fileData: {
    type: Buffer,
    default: null,
  },

  extracted: {
    skills: {
      type: [String],
      default: [],
    },
    education: {
      type: String,
      default: "",
    },
    experience: {
      type: String,
      default: "",
    },
  },

  uploadedAt: {
    type: Date,
    default: Date.now,
  },
});

export default mongoose.model("Resume", resumeSchema);
