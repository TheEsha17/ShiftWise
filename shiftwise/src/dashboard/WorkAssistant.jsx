import { useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import api from '../api/axios';

export default function WorkAssistant() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const ask = async (event) => {
    event.preventDefault();
    const text = question.trim();
    if (!text || sending) return;

    setQuestion('');
    setError('');
    setMessages((current) => [...current, { role: 'employee', text }]);
    setSending(true);
    try {
      const { data } = await api.post('/employee-assistant/work', { question: text });
      setMessages((current) => [...current, { role: 'assistant', text: data.answer }]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not get an answer. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="card ai-card">
      <div className="ch">
        <h2><Sparkles size={20} /> AI Work Assistant</h2>
        <button className="btn p" type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? 'Hide assistant' : 'Ask AI About My Schedule'}
        </button>
      </div>
      {open && <>
        <p className="ai-intro">Ask about upcoming shifts, this or next week’s hours, or attendance. Answers use your ShiftWise records and built-in rules only—no external AI service—and won’t submit or change requests.</p>
        <div className="ai-messages" aria-live="polite">
          {!messages.length && <p className="ai-empty">Try “How many hours am I scheduled this week?” or “How many hours am I scheduled next week?”</p>}
          {messages.map((message, index) => (
            <article className={`ai-message ${message.role}`} key={`${message.role}-${index}`}>
              <b>{message.role === 'employee' ? 'You' : 'ShiftWise Assistant'}</b>
              <p>{message.text}</p>
            </article>
          ))}
          {sending && <p className="ai-loading" role="status">Checking your ShiftWise information…</p>}
        </div>
        {error && <p className="err" role="alert">{error}</p>}
        <form className="ai-form" onSubmit={ask}>
          <label className="sr-only" htmlFor="work-assistant-question">Ask about your schedule or attendance</label>
          <textarea
            id="work-assistant-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            maxLength={1000}
            placeholder="Ask about your shifts, hours or attendance…"
            rows={3}
            required
          />
          <button className="btn p" type="submit" disabled={sending || !question.trim()}>
            <Send size={15} />{sending ? 'Sending…' : 'Ask'}
          </button>
        </form>
        <small className="ai-disclaimer">Answers are based on available records and may not reflect company policies. Confirm important details with your manager.</small>
      </>}
    </section>
  );
}
