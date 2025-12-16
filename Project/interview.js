const synth = window.speechSynthesis;
const recognition = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
recognition.lang = 'en-US';
recognition.interimResults = false;

let currentQuestion = "";
let currentIndex = 0;
let questionsArray = [];

// ✅ Speak question using Text-to-Speech
function askQuestion(text) {
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 1;
  utter.pitch = 1;
  utter.volume = 1;

  synth.speak(utter);

  utter.onend = () => {
    recognition.start(); // 🎤 Start voice recognition
  };
}

// ✅ Handle answer from user
recognition.onresult = async (event) => {
  const userAnswer = event.results[0][0].transcript;
  console.log("User Answer:", userAnswer);

  try {
    const response = await fetch("http://localhost:3000/evaluate-answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: currentQuestion,
        answer: userAnswer
      }),
    });

    const data = await response.json();

    const feedbackUtter = new SpeechSynthesisUtterance("Here is your feedback. " + data.feedback);
    synth.speak(feedbackUtter);

    feedbackUtter.onend = () => {
      setTimeout(startInterview, 2000); // Continue with next question
    };
  } catch (err) {
    console.error("Evaluation error:", err);
  }
};

// ✅ Interview control
function startInterview() {
  if (currentIndex < questionsArray.length) {
    currentQuestion = questionsArray[currentIndex];
    currentIndex++;
    askQuestion(currentQuestion);
  } else {
    const doneUtter = new SpeechSynthesisUtterance("The interview is completed. Great job!");
    synth.speak(doneUtter);
  }
}

// 🔁 Optional: restart if STT stops unexpectedly
recognition.onend = () => {
  // No action needed here
};

// ✅ Main logic — fetch data, generate questions, and start
document.addEventListener("DOMContentLoaded", () => {
  const userId = "sanjana01"; // 🔁 REPLACED localStorage with hardcoded user ID for practice

  fetch(`http://localhost:3000/get-user-data/${userId}`)
    .then(res => res.json())
    .then(userData => {
      if (!userData.resume || !userData.jd) {
        throw new Error("Resume or JD not found");
      }

      return fetch("http://localhost:3000/generate-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeText: userData.resume,
          jdText: userData.jd
        }),
      });
    })
    .then(res => res.json())
    .then(data => {
      if (!data.questions) {
        throw new Error("No questions received from backend");
      }

      questionsArray = data.questions
        .split(/\n+/)
        .filter(q => q.trim().length > 3);

      if (questionsArray.length === 0) {
        throw new Error("No valid questions found");
      }

      console.log("Interview Questions:", questionsArray);

      setTimeout(() => {
        startInterview(); // 🎙️ Start interview
      }, 5000); // delay for Jitsi load
    })
    .catch(err => {
      console.error("Error starting interview:", err.message);
      alert("Interview setup failed. Please try again.");
    });
});
