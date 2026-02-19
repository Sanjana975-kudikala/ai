import mongoose from "mongoose";

const activitySchema = new mongoose.Schema({
  email: { type: String, required: true },
  action: { type: String, required: true },
  time: { type: Date, default: Date.now }
});

export default mongoose.model("Activity", activitySchema);
