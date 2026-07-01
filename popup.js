import { evaluatePrivacyPolicy } from './evaluator.js';

// ================= 您的阿里云百炼配置（直接内置）=================
const DEFAULT_API_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1";
const DEFAULT_API_KEY = "sk-84eae14442ed4769b39ca24c8592d3cf";
// ===============================================================

document.getElementById('analyzeBtn').addEventListener('click', async () => {
  const btn = document.getElementById('analyzeBtn');
  const loading = document.getElementById('loading');
  const resultArea = document.getElementById('resultArea');
  const errorMsg = document.getElementById('errorMsg');
  btn.disabled = true;
  loading.style.display = 'block';
  resultArea.style.display = 'none';
  errorMsg.style.display = 'none';

  try {
    // 1. 提取隐私政策文本
    const response = await chrome.runtime.sendMessage({ action: "extractPrivacyPolicy" });
    let policyText = response.text;
    if (!policyText) {
      throw new Error("未能在当前页面找到隐私政策文本，请手动确认页面是否为隐私政策页面。");
    }
    if (typeof policyText === 'object' && policyText.needFetch) {
      const fetchResp = await fetch(policyText.url);
      policyText = await fetchResp.text();
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = policyText;
      policyText = tempDiv.innerText;
    }
    if (!policyText || policyText.length < 200) {
      throw new Error("提取的文本过短，可能不是完整的隐私政策。");
    }

    // 2. 本地评分
    const scores = evaluatePrivacyPolicy(policyText);

    // 3. 获取用户存储的配置（若有则覆盖默认，无则使用默认）
    const storage = await chrome.storage.sync.get(['openaiApiKey', 'openaiApiBaseUrl']);
    let apiKey = storage.openaiApiKey || DEFAULT_API_KEY;
    let apiBaseUrl = storage.openaiApiBaseUrl || DEFAULT_API_BASE_URL;

    let aiAnalysis = "正在调用大模型分析...";
    try {
      aiAnalysis = await callLLMAnalysis(policyText, scores, apiKey, apiBaseUrl);
    } catch (llmErr) {
      console.error(llmErr);
      aiAnalysis = `⚠️ 大模型调用失败：${llmErr.message}<br>请检查网络或API配置。当前使用默认阿里云百炼配置。`;
    }

    // 4. 显示结果
    document.getElementById('fuzzyTotal').innerText = scores.fuzzyTotal;
    document.getElementById('grade').innerText = scores.grade;
    document.getElementById('clarity').innerText = scores.clarity;
    document.getElementById('readability').innerText = scores.readability;
    document.getElementById('rights').innerText = scores.rightsScore;
    document.getElementById('security').innerText = scores.securityScore;
    document.getElementById('access').innerText = scores.accessibility;
    document.getElementById('interact').innerText = scores.interactivity;
    document.getElementById('missingDetails').innerHTML = `<strong>权利缺失:</strong> ${scores.rightsMissing}<br><strong>安全缺失:</strong> ${scores.securityMissing}`;
    document.getElementById('aiAnalysis').innerHTML = aiAnalysis.replace(/\n/g, '<br>');
    resultArea.style.display = 'block';
  } catch (err) {
    errorMsg.innerText = err.message;
    errorMsg.style.display = 'block';
  } finally {
    loading.style.display = 'none';
    btn.disabled = false;
  }
});

// 调用大模型（兼容 OpenAI 格式）
async function callLLMAnalysis(text, scores, apiKey, apiBaseUrl) {
  const sampleText = text.slice(0, 4000);
  const prompt = `你是一位隐私政策分析专家。请根据以下评分结果和原文片段，对这份隐私政策的模糊性、可读性、用户权利和信息安全性进行简要评价，并给出2-3条改进建议。评分结果：总分${scores.fuzzyTotal}（等级${scores.grade}），告知明确性${scores.clarity}，可读性${scores.readability}，权利完整性${scores.rightsScore}，安全性${scores.securityScore}。缺失项：${scores.rightsMissing} / ${scores.securityMissing}。原文片段：${sampleText}`;

  const url = `${apiBaseUrl}/chat/completions`;
  console.log("调用大模型接口，URL:", url);
  console.log("API Key 前缀:", apiKey?.substring(0, 10));
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: "qwen-max",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 600,
      temperature: 0.5
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`HTTP ${response.status}: ${errText}`);
  }

  const data = await response.json();
  if (data.error) {
    throw new Error(`大模型错误: ${data.error.message}`);
  }
  return data.choices[0].message.content;
}