// 接收来自popup的消息，执行内容提取
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "extractPrivacyPolicy") {
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
      chrome.scripting.executeScript({
        target: {tabId: tabs[0].id},
        func: extractPrivacyPolicyFromPage
      }, (results) => {
        if (results && results[0] && results[0].result) {
          sendResponse({text: results[0].result});
        } else {
          sendResponse({text: null, error: "未能提取到隐私政策文本"});
        }
      });
    });
    return true; // 保持异步响应
  }
});

// 此函数注入到页面中执行
function extractPrivacyPolicyFromPage() {
  // 1. 检查当前页面本身是否包含隐私政策特征
  const bodyText = document.body.innerText;
  const isPrivacyPage = /隐私政策|隐私声明|Privacy Policy/i.test(bodyText);
  
  if (isPrivacyPage && bodyText.length > 500) {
    // 直接提取正文
    return extractMainContent();
  }
  
  // 2. 查找常见隐私政策链接并获取内容
  const links = Array.from(document.querySelectorAll('a'));
  const privacyLink = links.find(link => {
    const href = link.href || '';
    const text = link.innerText;
    return /隐私政策|隐私声明|Privacy Policy/i.test(text) || /privacy/i.test(href);
  });
  
  if (privacyLink && privacyLink.href) {
    // 由于跨域限制，background script 中 fetch，这里返回 url 让 background 做
    return {needFetch: true, url: privacyLink.href};
  }
  
  // 3. 如果都不行，尝试提取当前页面的长文本段落
  if (bodyText.length > 1000) {
    return extractMainContent();
  }
  
  return null;
  
  function extractMainContent() {
    // 简单提取页面主体内容：优先 <article>, <main>, 或所有p, div
    let content = '';
    const mainElem = document.querySelector('article, main, .privacy-policy, .policy-content');
    if (mainElem) {
      content = mainElem.innerText;
    } else {
      const paragraphs = document.querySelectorAll('p, div');
      let temp = [];
      for (let p of paragraphs) {
        if (p.innerText.length > 100) temp.push(p.innerText);
        if (temp.join(' ').length > 5000) break;
      }
      content = temp.join('\n');
    }
    // 清理过长的空白
    content = content.replace(/\s+/g, ' ').trim();
    if (content.length < 200) return null;
    return content;
  }
}