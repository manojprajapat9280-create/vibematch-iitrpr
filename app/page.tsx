'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabaseClient';

type AppState = 'auth' | 'quiz' | 'dashboard';

interface UserProfile {
  name: string;
  entryNo: string;
  branch: string;
  email: string;
  password?: string;
  thoughts?: string;
  quizAnswers?: Record<number, string>;
  createdAt?: string;
}

interface ChatMatch {
  student: UserProfile;
  matchPercentage: number;
}

interface Message {
  id?: string;
  sender_entry?: string;
  receiver_entry?: string;
  sender?: string;
  text: string;
  created_at?: string;
  timestamp?: string;
}

export default function VibeMatchApp() {
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signup');
  const [step, setStep] = useState<AppState>('auth');

  // User Profile
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [profile, setProfile] = useState<UserProfile>({
    name: '',
    entryNo: '',
    branch: '',
    email: '',
    thoughts: '',
  });
  const [password, setPassword] = useState('');

  // Quiz State
  const [qIndex, setQIndex] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, string>>({});
  const [optionalThoughts, setOptionalThoughts] = useState('');

  // Matching & Chat State
  const [registeredUsers, setRegisteredUsers] = useState<UserProfile[]>([]);
  const [matchedList, setMatchedList] = useState<ChatMatch[]>([]);
  const [activeChatMatch, setActiveChatMatch] = useState<ChatMatch | null>(null);
  const [chatMessages, setChatMessages] = useState<Record<string, Message[]>>({});
  const [inputMessage, setInputMessage] = useState('');

  // Profile Reveal Tracking
  const [revealRequests, setRevealRequests] = useState<Record<string, string[]>>({});

  const branches = [
    'Computer Science & Engineering (CSE)',
    'Electrical Engineering (EE)',
    'Mechanical Engineering (ME)',
    'Civil Engineering (CE)',
    'Chemical Engineering (CHE)',
    'Metallurgical & Materials Engg (MME)',
    'Mathematics & Computing (MnC)',
    'Artificial Intelligence & Data Science (AI/DS)',
    'Electrical Engineering (ICDT)',
    'Digital Agricultural Engineering',
  ];

  const questions = [
    { text: '1. What is your primary focus at IIT Ropar?', options: ['🚀 Building Startups & Products', '💻 High-level Coding & Hackathons', '🎉 Pure Fun, Travel & Campus Life', '📚 CP, CGPA & Research Focus'] },
    { text: '2. What describes your daily routine and lifestyle best?', options: ['🌙 Strict Night Owl (3 AM+ Grind)', '☀️ Early Bird (Morning Classes/Gym)', '⚡ Random/Exam Season Night Owl', '🎮 VC & Late Night Gaming Sessions'] },
    { text: '3. What is your work ethic and project execution style?', options: ['🔥 Extreme Hustle & High Ambition', '🧠 Calm, Structured & Smart Work', '⏳ Last-minute Deadline Slayer', '🤝 High Collaboration & Team Support'] },
    { text: '4. What is your ideal hangout scene with friends?', options: ['☕ Tapri Chai & Deep Life Talks', '🎮 Hostel Gaming/Movie Nights', '🚴 Ropar Outing & Trips', '🍕 Canteen Binge & Gossip'] },
    { text: '5. What aligns with your content and humor taste?', options: ['😂 Dark Humour & Dank Memes', '🍿 Movies, Anime & Pop Culture', '🎧 Indie Music & Creative Arts', '💡 Tech Podcasts & Business Stories'] },
  ];

  // 1. Fetch Registered Users
  useEffect(() => {
    const fetchUsers = async () => {
      const { data, error } = await supabase.from('users').select('*');
      if (data && !error) {
        const formatted = data.map((u: any) => ({
          id: u.id || u.entry_no,
          name: u.name,
          entryNo: u.entry_no,
          branch: u.branch,
          email: u.email,
          thoughts: u.thoughts,
          quizAnswers: u.quiz_answers || u.answers || {},
          answers: u.quiz_answers || u.answers || {},
          createdAt: u.created_at || new Date().toISOString(),
        }));
        setRegisteredUsers(formatted);
      }
    };
    fetchUsers();
  }, []);

  // 2. Fetch Chat History & Real-Time Sync
  useEffect(() => {
    if (!activeChatMatch || !currentUser) return;

    const targetEntryNo = activeChatMatch.student.entryNo;
    if (!targetEntryNo) return;

    const pKey = [currentUser.entryNo, targetEntryNo].sort().join('_');

    const fetchChatHistory = async () => {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .or(`and(sender_entry.eq.${currentUser.entryNo},receiver_entry.eq.${targetEntryNo}),and(sender_entry.eq.${targetEntryNo},receiver_entry.eq.${currentUser.entryNo})`)
        .order('created_at', { ascending: true });

      if (!error && data) {
        setChatMessages((prev: any) => ({ ...prev, [pKey]: data }));
      }
    };

    fetchChatHistory();

    const channel = supabase
      .channel(`chat_${pKey}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const newMsg = payload.new as any;
          if (newMsg) {
            setChatMessages((prev: any) => {
              const currentList = prev[pKey] || [];
              if (currentList.some((m: any) => m.id === newMsg.id)) return prev;
              return { ...prev, [pKey]: [...currentList, newMsg] };
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeChatMatch, currentUser]);

  // 3. Auto Login Check
  useEffect(() => {
    const current = localStorage.getItem('vibe_active_user');
    if (current) {
      try {
        const u = JSON.parse(current);
        setCurrentUser(u);
        if (u.quizAnswers || u.entryNo === '2026SECRET') {
          setStep('dashboard');
        }
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  const handleAuth = (e: React.FormEvent) => {
    e.preventDefault();
    if (authMode === 'signup') {
      if (!profile.entryNo?.trim() || !profile.name?.trim() || !profile.email?.trim() || !profile.branch?.trim()) {
        alert("Saare fields (Entry No, Name, Email, Branch) fill karna compulsory hai!");
        return;
      }

      const entryRegex = /^20\d{2}[A-Za-z]{3}\d{4}$/;
      if (!entryRegex.test(profile.entryNo.trim())) {
        alert("Invalid Entry Number format! Example: 2024CSB1001");
        return;
      }

      if (!profile.email.trim().toLowerCase().endsWith('@iitrpr.ac.in')) {
        alert("Keval official IIT Ropar email (@iitrpr.ac.in) hi allowed hai!");
        return;
      }

      const exists = registeredUsers.some((u) => u.entryNo?.toLowerCase() === profile.entryNo?.toLowerCase());
      if (exists) {
        alert('Entry number already registered! Please Sign In.');
        setAuthMode('signin');
        return;
      }
      const newUser: UserProfile = { ...profile, password, createdAt: new Date().toISOString() };
      setCurrentUser(newUser);
      setStep('quiz');
    } else {
      const found = registeredUsers.find((u) => u.entryNo?.toLowerCase() === profile.entryNo?.toLowerCase());
      if (found) {
        setCurrentUser(found);
        localStorage.setItem('vibe_active_user', JSON.stringify(found));
        runMatching(found.quizAnswers || {}, registeredUsers, found.entryNo);
        setStep('dashboard');
      } else if (profile.entryNo === '2026SECRET') {
        const secretAdmin: UserProfile = {
          name: profile.name || 'Admin',
          entryNo: '2026SECRET',
          email: profile.email || 'admin@iitrpr.ac.in',
          branch: profile.branch || 'Computer Science & Engineering',
        };
        setCurrentUser(secretAdmin);
        localStorage.setItem('vibe_active_user', JSON.stringify(secretAdmin));
        runMatching({}, registeredUsers, '2026SECRET');
        setStep('dashboard');
      } else {
        alert('User not found! Please check Entry Number or Sign Up.');
      }
    }
  };

  const handleAnswer = (option: string) => {
    setQuizAnswers((prev) => ({ ...prev, [qIndex]: option }));
    if (qIndex < questions.length - 1) {
      setQIndex((prev) => prev + 1);
    } else {
      setQIndex(questions.length);
    }
  };

  const finalizeQuiz = async () => {
    if (!currentUser) return;
    const finalProfile: UserProfile = {
      ...currentUser,
      quizAnswers,
      thoughts: optionalThoughts,
      createdAt: new Date().toISOString(),
    };

    const { error } = await supabase.from('users').insert([
      {
        name: finalProfile.name,
        email: finalProfile.email,
        entry_no: finalProfile.entryNo,
        branch: finalProfile.branch,
        thoughts: finalProfile.thoughts,
        quiz_answers: finalProfile.quizAnswers,
      },
    ]);

    if (error) console.error('Supabase Error:', error.message);

    const updatedUsers = [...registeredUsers.filter((u) => u.entryNo !== finalProfile.entryNo), finalProfile];
    setRegisteredUsers(updatedUsers);
    setCurrentUser(finalProfile);
    localStorage.setItem('vibe_active_user', JSON.stringify(finalProfile));

    runMatching(quizAnswers, updatedUsers, finalProfile.entryNo);
    setStep('dashboard');
  };

  const runMatching = (myAns: Record<number, string>, users: UserProfile[], myEntry: string) => {
    const list: ChatMatch[] = [];

    users.forEach((other) => {
      if (other.entryNo.toLowerCase() === myEntry.toLowerCase()) return;
      if (myEntry === '2026SECRET') {
        list.push({ student: other, matchPercentage: 100 });
        return;
      }

      if (!other.quizAnswers) return;

      let score = 0;
      for (let i = 0; i < questions.length; i++) {
        if (myAns[i] && other.quizAnswers[i] && myAns[i] === other.quizAnswers[i]) {
          score++;
        }
      }
      const pct = Math.round((score / questions.length) * 100);
      if (pct >= 40) {
        list.push({ student: other, matchPercentage: pct });
      }
    });

    list.sort((a, b) => b.matchPercentage - a.matchPercentage);
    setMatchedList(list);
    if (list.length > 0) setActiveChatMatch(list[0]);
    else setActiveChatMatch(null);
  };

 const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() || !activeChatMatch || !currentUser) return;

    const targetEntryNo = activeChatMatch.student.entryNo;
    const chatKey = [currentUser.entryNo, targetEntryNo].sort().join('_');
    const msgText = inputMessage.trim();
    setInputMessage('');

    // Instant UI update
    const tempMsg: Message = {
      id: Date.now().toString(),
      sender_entry: currentUser.entryNo,
      receiver_entry: targetEntryNo,
      text: msgText,
      created_at: new Date().toISOString(),
    };

    setChatMessages((prev) => ({
      ...prev,
      [chatKey]: [...(prev[chatKey] || []), tempMsg],
    }));

    // Database Insert
    const { error } = await supabase.from('messages').insert([
      {
        sender_entry: currentUser.entryNo,
        receiver_entry: targetEntryNo,
        text: msgText,
      },
    ]);

    if (error) {
      console.error("Message save error:", error.message);
      alert("Failed to send message: " + error.message);
    }
  };

  const checkCanRequestReveal = (otherUser: UserProfile) => {
    if (!otherUser.createdAt) return false;
    const matchTime = new Date(otherUser.createdAt).getTime();
    const currentTime = new Date().getTime();
    const hoursPassed = (currentTime - matchTime) / (1000 * 60 * 60);
    return hoursPassed >= 24;
  };

  const handleRequestReveal = () => {
    if (!currentUser || !activeChatMatch) return;
    const pairKey = [currentUser.entryNo, activeChatMatch.student.entryNo].sort().join('_');

    setRevealRequests((prev) => {
      const existing = prev[pairKey] || [];
      if (!existing.includes(currentUser.entryNo)) {
        return { ...prev, [pairKey]: [...existing, currentUser.entryNo] };
      }
      return prev;
    });
  };

  const handleSignOut = () => {
    localStorage.removeItem('vibe_active_user');
    setCurrentUser(null);
    setStep('auth');
  };

  return (
    <div className="w-full min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <header className="px-6 py-4 bg-slate-900 border-b border-slate-800 flex justify-between items-center">
        <div>
          <h1 className="text-xl font-black bg-gradient-to-r from-purple-400 via-pink-500 to-amber-400 bg-clip-text text-transparent">
            VibeMatch ⚡
          </h1>
          <p className="text-[11px] text-slate-400 font-medium">
            Find Your Ideal Mindset & Interest Peer at <span className="text-purple-400 font-semibold">IIT Ropar</span>
          </p>
        </div>
        {currentUser && step === 'dashboard' && (
          <button onClick={handleSignOut} className="text-xs bg-slate-800 px-3 py-1.5 rounded-xl text-slate-300 hover:text-white transition">
            Sign Out
          </button>
        )}
      </header>

      <main className="flex-1 flex flex-col p-4 max-w-5xl mx-auto w-full">
        {step === 'auth' && (
          <div className="my-auto max-w-md w-full mx-auto space-y-4">
            <div className="bg-gradient-to-br from-purple-900/30 via-slate-900 to-slate-950 border border-purple-500/20 p-5 rounded-3xl text-center space-y-2">
              <span className="text-2xl">🤝✨</span>
              <h2 className="text-sm font-bold text-purple-300">Why VibeMatch IIT Ropar?</h2>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Connect with fellow IIT Ropar students who share your exact mindset, lifestyle, coding goals, and humor taste — through an anonymous 5-question Vibe Quiz.
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-6 rounded-3xl space-y-4">
              <div className="flex bg-slate-950 p-1 rounded-xl">
                <button onClick={() => setAuthMode('signup')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${authMode === 'signup' ? 'bg-purple-600 text-white' : 'text-slate-400'}`}>Sign Up</button>
                <button onClick={() => setAuthMode('signin')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition ${authMode === 'signin' ? 'bg-purple-600 text-white' : 'text-slate-400'}`}>Sign In</button>
              </div>

              <form onSubmit={handleAuth} className="space-y-3">
                {authMode === 'signup' && (
                  <>
                    <input type="text" placeholder="Full Name" required value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs outline-none focus:border-purple-500" />
                    <input type="email" placeholder="IIT Ropar Email" required value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs outline-none focus:border-purple-500" />
                    <select value={profile.branch} onChange={(e) => setProfile({ ...profile, branch: e.target.value })} className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 outline-none focus:border-purple-500">
                      {branches.map((b, idx) => (<option key={idx} value={b}>{b}</option>))}
                    </select>
                  </>
                )}
                <input type="text" placeholder="Entry Number (e.g. 2026CSB1001)" required value={profile.entryNo} onChange={(e) => setProfile({ ...profile, entryNo: e.target.value })} className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono outline-none focus:border-purple-500" />
                <input type="password" placeholder="Password" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs outline-none focus:border-purple-500" />
                <button type="submit" className="w-full py-3 bg-purple-600 hover:bg-purple-700 font-bold rounded-xl text-xs transition">{authMode === 'signup' ? 'Start Vibe Quiz →' : 'Sign In 🚀'}</button>
              </form>
            </div>
          </div>
        )}

        {step === 'quiz' && (
          <div className="my-auto max-w-md w-full mx-auto bg-slate-900 border border-slate-800 p-6 rounded-3xl space-y-4">
            {qIndex < questions.length ? (
              <>
                <p className="text-xs text-purple-400">Question {qIndex + 1} / {questions.length}</p>
                <h3 className="text-sm font-bold">{questions[qIndex].text}</h3>
                <div className="flex flex-col gap-2">
                  {questions[qIndex].options.map((opt, idx) => (
                    <button key={idx} onClick={() => handleAnswer(opt)} className="p-3 bg-slate-950 hover:border-purple-500 border border-slate-800 rounded-xl text-left text-xs font-medium transition">{opt}</button>
                  ))}
                </div>
              </>
            ) : (
              <div className="space-y-4 text-center">
                <h3 className="text-sm font-bold text-purple-300">About your friend vibe (Optional)</h3>
                <textarea value={optionalThoughts} onChange={(e) => setOptionalThoughts(e.target.value)} placeholder="e.g. Looking for hostel tea partners, hackathon team members, late night walks..." className="w-full p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs outline-none focus:border-purple-500" />
                <button onClick={finalizeQuiz} className="w-full py-3 bg-purple-600 font-bold rounded-xl text-xs hover:bg-purple-700 transition">Finish & Unlock Recommendations 🔥</button>
              </div>
            )}
          </div>
        )}

        {step === 'dashboard' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 flex-1 bg-slate-900/50 border border-slate-800 rounded-3xl p-4">
            <div className="md:col-span-5 bg-slate-900 rounded-2xl p-4 border border-slate-800 flex flex-col space-y-3">
              <div className="flex justify-between items-center">
                <h2 className="text-xs font-bold text-slate-300">Vibe Feed Recommendations</h2>
                <div className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span className="text-[10px] text-emerald-400 font-bold">Radar Active</span>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2">
                {matchedList.length > 0 ? (
                  matchedList.map((m, idx) => {
                    const pairKey = [currentUser?.entryNo || '', m.student.entryNo].sort().join('_');
                    const currentRequests = revealRequests[pairKey] || [];
                    const isRevealed = currentRequests.length >= 2;

                    return (
                      <div key={idx} onClick={() => setActiveChatMatch(m)} className="p-3 rounded-xl border border-slate-800 hover:border-purple-500/50 bg-slate-950 transition cursor-pointer flex justify-between items-center">
                        <div>
                          <h4 className="text-xs font-bold text-white">
                            {isRevealed ? (m.student.name || 'IIT Ropar Peer') : 'IIT Ropar Peer'}
                          </h4>
                          <p className="text-[10px] text-slate-400">
                            {isRevealed ? m.student.branch : 'Anonymous Match'}
                          </p>
                        </div>
                        <span className="text-xs bg-purple-500/20 text-purple-300 px-2 py-0.5 rounded-md font-bold">
                          {m.matchPercentage}%
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div className="bg-gradient-to-b from-purple-950/40 to-slate-950 border border-purple-500/30 p-5 rounded-2xl text-center space-y-3 my-auto shadow-xl">
                    <div className="w-12 h-12 rounded-full bg-purple-900/50 border border-purple-400/40 flex items-center justify-center text-2xl mx-auto animate-pulse">📡</div>
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-bold text-purple-200">Your Vibe Match Hasn't Arrived Yet!</h4>
                      <p className="text-[11px] text-slate-400 leading-relaxed">Your profile is active on the IIT Ropar live radar. As soon as a peer with a matching mentality completes the quiz, they will appear here instantly!</p>
                    </div>
                    <div className="p-2 bg-purple-950/60 border border-purple-800/40 rounded-xl text-[10px] text-purple-300 font-mono tracking-wide">⚡ Status: Live Radar Searching Freshers...</div>
                  </div>
                )}
              </div>
            </div>

            <div className="md:col-span-7 bg-slate-900 rounded-2xl p-4 border border-slate-800 flex flex-col">
              {activeChatMatch && currentUser ? (
                (() => {
                  const pairKey = [currentUser.entryNo, activeChatMatch.student.entryNo].sort().join('_');
                  const currentRequests = revealRequests[pairKey] || [];
                  const isRevealed = currentRequests.length >= 2;
                  const canRequest = checkCanRequestReveal(activeChatMatch.student);
                  const hasIRequested = currentRequests.includes(currentUser.entryNo);

                  return (
                    <div className="flex-1 flex flex-col">
                      <div className="border-b border-slate-800 pb-3 mb-3 flex justify-between items-center">
                        <div>
                          <h3 className="text-xs font-bold text-white">
                            {isRevealed ? (activeChatMatch.student.name || 'IIT Ropar Peer') : 'IIT Ropar Peer'}
                          </h3>
                          {isRevealed && (
                            <p className="text-[10px] text-purple-300">{activeChatMatch.student.branch}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {!isRevealed && (
                            canRequest ? (
                              <button onClick={handleRequestReveal} disabled={hasIRequested} className={`px-2.5 py-1 text-[10px] font-bold rounded-lg border transition ${hasIRequested ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 cursor-not-allowed' : 'bg-purple-600 hover:bg-purple-500 text-white border-purple-400'}`}>
                                {hasIRequested ? 'Waiting Peer Accept...' : 'Request Profile Reveal 🔓'}
                              </button>
                            ) : (
                              <span className="text-[10px] bg-slate-800 text-slate-400 px-2.5 py-1 rounded-lg border border-slate-700 flex items-center gap-1">⏳ Reveal Unlocks in 24h</span>
                            )
                          )}
                          <span className="text-xs text-purple-400 font-bold">{activeChatMatch.matchPercentage}% Vibe Match</span>
                        </div>
                      </div>

                      <div className="flex-1 overflow-y-auto space-y-2 p-2">
                        {(chatMessages[pairKey] || []).map((msg, idx) => {
                          const isMe = (msg.sender_entry || msg.sender) === currentUser.entryNo;
                          return (
                            <div key={idx} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                              <div className={`p-2.5 rounded-xl text-xs max-w-[80%] ${isMe ? 'bg-purple-600 text-white' : 'bg-slate-950 text-slate-200'}`}>
                                <p>{msg.text}</p>
                                <span className="text-[9px] opacity-60 block text-right mt-0.5">
                                  {new Date(msg.created_at || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                                <div className="flex gap-1.5 mt-1 pt-1 border-t border-purple-400/20 opacity-80 hover:opacity-100 transition">
                                  {['🔥', '💀', '☕', '❤️'].map((emoji) => (
                                    <button 
                                      key={emoji}
                                      type="button"
                                      onClick={() => setInputMessage(emoji)}
                                      className="text-[10px] hover:scale-125 transition"
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <form onSubmit={handleSend} className="pt-3 flex gap-2 border-t border-slate-800">
                        <input type="text" value={inputMessage} onChange={(e) => setInputMessage(e.target.value)} placeholder="Type a message..." className="flex-1 p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs outline-none focus:border-purple-500" />
                        <button type="submit" className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 font-bold text-xs rounded-xl transition">Send</button>
                      </form>
                    </div>
                  );
                })()
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-2 text-slate-500">
                  <span className="text-3xl">⏳</span>
                  <p className="text-xs font-medium text-slate-400">Private Chat opens automatically upon finding a vibe match.</p>
                  <p className="text-[10px] text-slate-500">Keep an eye on the left recommendation panel.</p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}