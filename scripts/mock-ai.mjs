// A tiny OpenAI-compatible mock used by QA to exercise the full BYOK + gateway path.
// Usage: node scripts/mock-ai.mjs [port]   (default 8791)
import http from 'node:http';

const port = Number(process.argv[2] || 8791);

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function systemOf(body) {
  if (typeof body.system === 'string') return body.system;
  return (body.messages || []).filter((m) => m.role === 'system').map((m) => m.content).join('\n');
}

function userTextOf(body) {
  return (body.messages || []).filter((m) => m.role === 'user').map((m) => m.content).join('\n');
}

function mockReply(system, userText) {
  if (system.includes('meticulous, kind language coach')) {
    const taskIds = [...system.matchAll(/^- ([a-z0-9-]+):/gm)].map((m) => m[1]);
    const latest = userText.split('LATEST LEARNER MESSAGE:').pop()?.trim() ?? '';
    const corrections = [];
    if (/I want order/i.test(latest)) {
      corrections.push({
        wrong: 'I want order',
        correct: "I'd like to order",
        explanation: '点单时用 “I’d like to…” 更礼貌自然，也符合咖啡馆的语域。',
        category: 'naturalness',
      });
    }
    return JSON.stringify({
      corrections,
      chunks: [
        { text: "I'd like to order", meaning: '我想点……（礼貌、自然的点单开头）', example: "I'd like to order a flat white, please." },
      ],
      completedTaskIds: taskIds.slice(0, 1),
      praise: '你清楚地说出了咖啡名和杯型，开场很稳。',
    });
  }
  if (system.includes('end-of-session note')) {
    return JSON.stringify({
      headline: '你把点单这件事，说得像自己的事了。',
      note: '这一场你从头到尾都在用英语完成事情，而且记得说 please。下一次可以试着多问一句“What do you recommend?”，让对话更像闲聊，而不只是交易。',
      strengths: ['把大小和奶的选择说清楚了', '在结尾自然地说了谢谢'],
      focus: ['试着多问一个开放式问题', '把 “I’d like to…” 用成习惯'],
    });
  }
  if (system.includes('nuanced translator')) {
    return JSON.stringify({
      translation: 'Could we have the bill, please?',
      alternatives: [
        { label: '更随意', text: 'Can we get the check, please?', note: '美式日常说法，更口语。' },
        { label: '更正式', text: 'May we have the bill, please?', note: '更礼貌、稍正式。' },
      ],
      notes: ['英式英语更常用 bill，美式英语更常说 check。', '“Could we…” 比 “Can we…” 更委婉一点。'],
      chunks: [
        { text: 'Could we have the bill, please?', meaning: '麻烦结账（礼貌、通用）', example: 'Could we have the bill, please? We’re in a bit of a hurry.' },
      ],
    });
  }
  if (system.includes('connectivity check')) return 'OK';
  // Roleplay reply, varied by learner turn count.
  const learnerTurns = (userText.match(/LEARNER:/g) || []).length;
  const replies = [
    "Lovely — one flat white, medium. What kind of milk would you like with that?",
    "Oat milk, easy. And I can make it extra hot for you. Anything from the pastry case?",
    "The almond croissant is still warm — it’s the one I’d pick today. Shall I add one?",
    "Perfect. That’s one medium oat flat white, extra hot, and an almond croissant. Is that for here or takeaway?",
    "Takeaway it is. That comes to nine pounds fifty, and you can tap right here. Thanks for asking about the blend — it’s a lovely one.",
  ];
  return replies[Math.min(learnerTurns, replies.length - 1)];
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET') {
    return json(res, 200, { ok: true, service: 'lingoloom-mock-ai' });
  }
  if (req.method !== 'POST' || !req.url.includes('/chat/completions')) {
    return json(res, 404, { error: { message: 'Not found' } });
  }
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', async () => {
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json(res, 400, { error: { message: 'Bad JSON' } });
    }
    const system = systemOf(body);
    const userText = userTextOf(body);
    const content = mockReply(system, userText);
    if (!body.stream) {
      return json(res, 200, {
        id: 'mock-chat',
        object: 'chat.completion',
        model: body.model || 'mock-lingo',
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 42, completion_tokens: 42, total_tokens: 84 },
      });
    }
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    const pieces = content.match(/.{1,9}/gs) || [content];
    for (const piece of pieces) {
      res.write(`data: ${JSON.stringify({ id: 'mock-chat', choices: [{ index: 0, delta: { content: piece } }] })}\n\n`);
      await new Promise((resolve) => setTimeout(resolve, 12));
    }
    res.write('data: [DONE]\n\n');
    res.end();
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[mock-ai] listening on http://127.0.0.1:${port}/v1`);
});
