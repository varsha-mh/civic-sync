
import { useState } from 'react';
import api from '../api';
import './Chatbot.css';

export default function Chatbot() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState([
    {
      sender: 'bot',
      text: 'Hello! I am the Civic Sync assistant. How can I help you today?'
    }
  ]);
  const [loading, setLoading] = useState(false);

  async function sendMessage(e) {
    e.preventDefault();

    const question = message.trim();
    if (!question || loading) return;

    setMessages(prev => [
      ...prev,
      { sender: 'user', text: question }
    ]);

    setMessage('');
    setLoading(true);

    try {
      const response = await api.post('/ai/chat', {
        message: question
      });

      setMessages(prev => [
        ...prev,
        {
          sender: 'bot',
          text: response.data.answer
        }
      ]);
    } catch (error) {
      setMessages(prev => [
        ...prev,
        {
          sender: 'bot',
          text: error.response?.data?.message ||
            'Sorry, I could not connect. Please try again.'
        }
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="civic-chatbot">
      {open && (
        <div className="chat-window">
          <div className="chat-header">
            <div>
              <strong>Civic Sync Assistant</strong>
              <small>Ask me about Civic Sync</small>
            </div>
            <button onClick={() => setOpen(false)}>×</button>
          </div>

          <div className="chat-messages">
            {messages.map((item, index) => (
              <div
                key={index}
                className={`chat-message ${item.sender}`}
              >
                {item.text}
              </div>
            ))}

            {loading && (
              <div className="chat-message bot">
                Thinking...
              </div>
            )}
          </div>

          <form className="chat-input" onSubmit={sendMessage}>
            <input
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Ask something..."
              maxLength={1000}
            />
            <button type="submit" disabled={loading || !message.trim()}>
              Send
            </button>
          </form>
        </div>
      )}

      <button
        className="chat-toggle"
        onClick={() => setOpen(!open)}
        aria-label="Open Civic Sync chatbot"
      >
        {open ? '×' : '💬'}
      </button>
    </div>
  );
}
