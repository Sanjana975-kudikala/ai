async function checkEligibility() {
  const fileInput = document.getElementById("resume");
  const company = document.getElementById("company").value;
  const resultDiv = document.getElementById("result");

  if (!fileInput.files.length || !company) {
    alert("Please upload a resume and select a company.");
    return;
  }

  const file = fileInput.files[0];
  const resumeText = await extractPDFText(file);
  const companyJD = getJobDescription(company);

  if (!companyJD) {
    resultDiv.innerHTML = "❌ Job description not found for selected company.";
    return;
  }

  const matchPercentage = calculateMatch(resumeText, companyJD);
  if (isNaN(matchPercentage)) {
    resultDiv.innerHTML = "⚠️ Could not calculate match percentage. Check input.";
    return;
  }

  if (matchPercentage >= 50) {
    resultDiv.innerHTML = `✅ Match Score: <strong>${matchPercentage}%</strong>. You are eligible!`;
    // Optionally navigate to next page:
    // window.location.href = 'interview.html';
  } else {
    resultDiv.innerHTML = `❌ Match score is too low (<strong>${matchPercentage}%</strong>). Please improve your resume according to the company JD.`;
  }
}

// Extract text from PDF file
async function extractPDFText(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  let text = "";

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items.map(item => item.str);
    text += strings.join(" ");
  }

  return text.toLowerCase();
}

// Simulated JD for each company (hardcoded)
function getJobDescription(company) {
  const jdMap = {
    infosys: "java spring boot rest api mysql problem solving communication skills",
    tcs: "python data analysis machine learning sql cloud computing teamwork",
    wipro: "javascript html css react frontend development communication skills"
  };
  return jdMap[company]?.toLowerCase() || "";
}

// Calculate match percentage based on overlapping keywords
function calculateMatch(resumeText, jdText) {
  const resumeWords = new Set(resumeText.toLowerCase().split(/\W+/));
  const jdWords = new Set(jdText.toLowerCase().split(/\W+/));

  let matchCount = 0;
  jdWords.forEach(word => {
    if (resumeWords.has(word)) matchCount++;
  });

  return Math.round((matchCount / jdWords.size) * 100);
}
