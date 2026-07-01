// 模糊种子词分类（论文表3.1扩展）
const VAGUE_CATEGORIES = {
  modality: new Set(["可以", "可能", "可能会", "或许", "或", "或者", "也许"]),
  condition: new Set(["根据需要", "在必要时", "视情况", "视情况而定", "根据实际情况", "酌情"]),
  generalization: new Set(["一般", "通常", "大部分", "多数", "部分", "某些", "一些", "合理", "适当", "尽可能", "尽量"]),
  numeric: new Set(["包括但不限于", "诸如", "例如", "等"])
};
const ACTION_WORDS = new Set(["收集", "使用", "共享", "披露", "转让", "存储", "处理", "保留", "删除", "访问", "更正", "撤回"]);

function tokenize(text) {
  return text.match(/[\u4e00-\u9fa5]+|[a-zA-Z]+/g) || [];
}

// 告知明确性（论文公式3.1-3.5）
function calculateClarity(text) {
  const words = tokenize(text);
  let categoryCounts = { modality:0, condition:0, generalization:0, numeric:0 };
  for (let w of words) {
    for (let [cat, set] of Object.entries(VAGUE_CATEGORIES)) {
      if (set.has(w)) categoryCounts[cat]++;
    }
  }
  const weights = { modality:0.4, condition:0.25, generalization:0.2, numeric:0.15 };
  let weightedVague = 0;
  for (let cat in weights) weightedVague += categoryCounts[cat] * weights[cat];
  
  const sentences = text.split(/[。！？；]/);
  let actionSentences = 0, vagueActionSentences = 0;
  for (let sent of sentences) {
    let hasAction = false, hasVague = false;
    for (let act of ACTION_WORDS) if (sent.includes(act)) hasAction = true;
    for (let set of Object.values(VAGUE_CATEGORIES)) {
      for (let v of set) if (sent.includes(v)) { hasVague = true; break; }
    }
    if (hasAction) {
      actionSentences++;
      if (hasVague) vagueActionSentences++;
    }
  }
  const contextPenalty = actionSentences > 0 ? (vagueActionSentences / actionSentences) * 30 : 0;
  
  let longFuzzySentences = 0;
  for (let sent of sentences) {
    if (sent.length > 20) {
      let hasVague = false;
      for (let set of Object.values(VAGUE_CATEGORIES)) {
        for (let v of set) if (sent.includes(v)) { hasVague = true; break; }
      }
      if (hasVague) longFuzzySentences++;
    }
  }
  const sentencePenalty = (longFuzzySentences / Math.max(sentences.length,1)) * 20;
  
  const totalVague = weightedVague + contextPenalty + sentencePenalty;
  const totalWords = words.length;
  let clarity = 100 - (totalVague / Math.max(totalWords,1)) * 120;
  clarity = Math.min(95, Math.max(30, clarity));
  return parseFloat(clarity.toFixed(1));
}

// 可读性（论文公式3.6-3.8）
function calculateReadability(text) {
  const sentences = text.split(/[。！？；]/).filter(s => s.trim().length > 5);
  if (sentences.length === 0) return 60;
  const avgLen = sentences.reduce((sum,s) => sum + s.length, 0) / sentences.length;
  const words = tokenize(text);
  const complexWords = words.filter(w => w.length >= 3).length;
  const complexRatio = (complexWords / Math.max(words.length,1)) * 100;
  let score = 100 - (avgLen * 0.4 + complexRatio * 0.3);
  score = Math.min(95, Math.max(30, score));
  return parseFloat(score.toFixed(1));
}

// 权利完整性（论文表3.5）
function calculateRights(text) {
  const rightsMap = {
    access: ["访问", "查阅", "获取", "知情"],
    correction: ["更正", "修正", "修改"],
    deletion: ["删除", "删除权"],
    withdraw: ["撤回", "撤销同意"],
    portability: ["转移", "数据可携带"],
    explanation: ["解释", "说明"],
    complaint: ["投诉", "异议"]
  };
  let missing = [];
  for (let [key, kws] of Object.entries(rightsMap)) {
    if (!kws.some(kw => text.includes(kw))) missing.push(key);
  }
  const score = Math.max(0, 100 - missing.length * 12);
  return { score: parseFloat(score.toFixed(1)), missing: missing.join(", ") || "无明显缺失" };
}

// 信息安全性（论文表3.5）
function calculateSecurity(text) {
  const securityMap = {
    encryption: ["加密"],
    storage: ["存储", "保存"],
    breach: ["泄露", "数据泄露"],
    assessment: ["安全评估", "风险评估"],
    protection: ["保护", "安全保护措施"]
  };
  let missing = [];
  for (let [key, kws] of Object.entries(securityMap)) {
    if (!kws.some(kw => text.includes(kw))) missing.push(key);
  }
  const score = Math.max(0, 100 - missing.length * 16);
  return { score: parseFloat(score.toFixed(1)), missing: missing.join(", ") || "无明显缺失" };
}

// 可达性（辅助）
function calculateAccessibility(text) {
  let score = 0;
  if (/https?:\/\/|本政策链接|隐私政策地址/i.test(text)) score += 40;
  if (/页脚|设置|首页|footer|setting/i.test(text)) score += 30;
  if (/移动端|手机|响应式|加载/i.test(text)) score += 30;
  return Math.min(100, score);
}

// 互动性（辅助）
function calculateInteractivity(text) {
  let score = 0;
  if (/目录|1\.|第一章|章节|折叠|导航/i.test(text)) score += 30;
  if (/搜索|查询|查找|keyword|search/i.test(text)) score += 20;
  if (/展开|折叠|详情|可视化|图表/i.test(text)) score += 30;
  if (/解释|个性化|聊天|问答|AI/i.test(text)) score += 20;
  return Math.min(100, score);
}

// 主函数
export function evaluatePrivacyPolicy(text) {
  const clarity = calculateClarity(text);
  const readability = calculateReadability(text);
  const fuzzyTotal = (clarity + readability) / 2;
  let grade = '';
  if (fuzzyTotal >= 85) grade = '优秀';
  else if (fuzzyTotal >= 75) grade = '良好';
  else if (fuzzyTotal >= 60) grade = '一般';
  else if (fuzzyTotal >= 45) grade = '较差';
  else grade = '极差';
  
  const rights = calculateRights(text);
  const security = calculateSecurity(text);
  
  return {
    fuzzyTotal: fuzzyTotal.toFixed(2),
    grade,
    clarity: clarity.toFixed(1),
    readability: readability.toFixed(1),
    rightsScore: rights.score,
    securityScore: security.score,
    accessibility: calculateAccessibility(text),
    interactivity: calculateInteractivity(text),
    rightsMissing: rights.missing,
    securityMissing: security.missing
  };
}