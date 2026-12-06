import { useEffect, useRef, useState } from 'react';
import { Mic, Square, X, Volume2 } from 'lucide-react';
import api from '../api';
import './VoiceAssistant.css';

const MAX_SECONDS = 30;
const TARGET_RATE = 16000;

// Convert whatever the browser recorded (webm / ogg / mp4) into a 16 kHz mono WAV,
// a format Gemini accepts on every browser.
async function blobToWav(blob) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close();

  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * TARGET_RATE), TARGET_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0);

  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (offset, str) => [...str].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE'); text(12, 'fmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, TARGET_RATE, true); view.setUint32(28, TARGET_RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => {
    const v = Math.max(-1, Math.min(1, s));
    view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  });
  return new Blob([view], { type: 'audio/wav' });
}

export default function VoiceAssistant() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('idle'); // idle | recording | processing | speaking
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const [lang, setLang] = useState('auto'); // auto | en-IN | hi-IN | kn-IN
  const [messages, setMessages] = useState([
    { sender: 'bot', text: 'Tap the microphone and tell me your problem or question. I will reply with voice.' }
  ]);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const cancelledRef = useRef(false);
  const audioRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, status]);

  useEffect(() => {
    if (status !== 'recording') return;
    const timer = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(timer);
  }, [status]);

  useEffect(() => { if (status === 'recording' && seconds >= MAX_SECONDS) stopRecording(); }, [seconds, status]);

  useEffect(() => () => { stopPlayback(); releaseMic(); }, []);

  function releaseMic() {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  }

  function stopPlayback() {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    window.speechSynthesis?.cancel();
  }

  function play(item) {
    stopPlayback();
    if (item.audio) {
      const audio = new Audio(`data:${item.audioMimeType || 'audio/wav'};base64,${item.audio}`);
      audioRef.current = audio;
      audio.onended = () => setStatus('idle');
      audio.onerror = () => setStatus('idle');
      setStatus('speaking');
      audio.play().catch(() => setStatus('idle'));
    } else if (window.speechSynthesis) {
      // Fallback: browser voice if Gemini speech is unavailable
      const utterance = new SpeechSynthesisUtterance(item.text);
      utterance.lang = item.language || 'en-IN';
      utterance.onend = () => setStatus('idle');
      utterance.onerror = () => setStatus('idle');
      setStatus('speaking');
      window.speechSynthesis.speak(utterance);
    }
  }

  async function startRecording() {
    setError('');
    stopPlayback();
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError('Voice recording is not supported in this browser. Please use Chrome or Edge.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      cancelledRef.current = false;
      recorder.ondataavailable = e => { if (e.data.size) chunksRef.current.push(e.data); };
      recorder.onstop = handleStopped;
      recorderRef.current = recorder;
      recorder.start();
      setSeconds(0);
      setStatus('recording');
    } catch {
      releaseMic();
      setError('Microphone access was blocked. Please allow the microphone and try again.');
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }

  function cancelRecording() {
    cancelledRef.current = true;
    stopRecording();
  }

  async function handleStopped() {
    releaseMic();
    if (cancelledRef.current) { setStatus('idle'); return; }
    const recorded = new Blob(chunksRef.current, { type: recorderRef.current?.mimeType || 'audio/webm' });
    if (recorded.size < 1000) { setError('That was too short. Please try again.'); setStatus('idle'); return; }

    setStatus('processing');
    try {
      const wav = await blobToWav(recorded);
      const form = new FormData();
      form.append('audio', wav, 'recording.wav');
      if (lang !== 'auto') form.append('language', lang);
      const { data } = await api.post('/voice/ask', form);

      const reply = {
        sender: 'bot', text: data.reply, nlp: data.nlp,
        audio: data.audio, audioMimeType: data.audioMimeType, language: data.language
      };
      setMessages(prev => [
        ...prev,
        { sender: 'user', text: data.transcript || '(could not hear anything)' },
        reply
      ]);
      play(reply);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not reach the voice assistant. Please try again.');
      setStatus('idle');
    }
  }

  function chips(nlp) {
    if (!nlp) return null;
    const items = [
      ['Intent', nlp.intent?.replace(/_/g, ' ')],
      ['Category', nlp.category !== 'None' && nlp.category],
      ['Urgency', nlp.urgency !== 'None' && nlp.urgency],
      ['Mood', nlp.sentiment]
    ].filter(([, v]) => v);
    return <div className="voice-chips">{items.map(([k, v]) => <span key={k}>{k}: <b>{v}</b></span>)}</div>;
  }

  const busy = status === 'processing';

  return (
    <div className="voice-assistant">
      {open && (
        <div className="voice-window">
          <div className="voice-header">
            <div>
              <strong>Voice Assistant</strong>
              <small>Speak in English, Hindi or Kannada</small>
            </div>
            <button type="button" onClick={() => { cancelledRef.current = true; stopRecording(); stopPlayback(); setStatus('idle'); setOpen(false); }}>
              <X size={20} />
            </button>
          </div>

          <div className="voice-messages">
            {messages.map((m, i) => (
              <div key={i} className={`voice-message ${m.sender}`}>
                {m.text}
                {m.sender === 'bot' && m.nlp && chips(m.nlp)}
                {m.sender === 'bot' && m.nlp && (
                  <button type="button" className="voice-replay" onClick={() => play(m)} disabled={status === 'recording' || busy}>
                    <Volume2 size={13} /> Play again
                  </button>
                )}
              </div>
            ))}
            {busy && <div className="voice-message bot">Listening to your recording...</div>}
            <div ref={bottomRef} />
          </div>

          {error && <div className="voice-error">{error}</div>}

          <div className="voice-lang">
            <label htmlFor="voice-lang">Reply language</label>
            <select id="voice-lang" value={lang} onChange={e => setLang(e.target.value)} disabled={status === 'recording' || busy}>
              <option value="auto">Auto-detect</option>
              <option value="en-IN">English</option>
              <option value="hi-IN">हिन्दी (Hindi)</option>
              <option value="kn-IN">ಕನ್ನಡ (Kannada)</option>
            </select>
          </div>

          <div className="voice-controls">
            {status === 'recording' ? (
              <>
                <button type="button" className="voice-record recording" onClick={stopRecording}>
                  <Square size={18} /> Send ({MAX_SECONDS - seconds}s)
                </button>
                <button type="button" className="voice-cancel" onClick={cancelRecording}>Cancel</button>
              </>
            ) : (
              <button type="button" className="voice-record" onClick={startRecording} disabled={busy}>
                <Mic size={18} /> {busy ? 'Please wait...' : status === 'speaking' ? 'Speaking... tap to ask again' : 'Tap to speak'}
              </button>
            )}
          </div>
        </div>
      )}

      <button type="button" className="voice-toggle" onClick={() => setOpen(!open)} aria-label="Open voice assistant" title="Voice assistant">
        {open ? <X size={24} /> : <Mic size={24} />}
      </button>
    </div>
  );
}
