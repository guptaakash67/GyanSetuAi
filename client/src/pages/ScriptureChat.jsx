import { useState, useRef, useEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import {
  BookOpenIcon,
  MenuIcon,
  MessageIcon,
  SettingsIcon,
  LogOutIcon,
  CopyIcon,
  RetryIcon,
} from "../components/Icons";
import { api, libraryApi } from "../lib/api";
import { useFetch } from "../hooks/useFetch";
import { useAuth } from "../context/AuthContext";

import scriptureInfo from "../data/scripture-info.json";

const CHAT_SETTINGS_KEY = "gyansetu.chat.settings";
const CHAT_HISTORY_KEY = "gyansetu.chat.history";
const CHAT_HISTORY_LIMIT = 20;
const DEFAULT_CHAT_SETTINGS = {
  appearance: "light",
  sendOnEnter: true,
  showSources: true,
};

function createChatId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function readChatHistory(storageKey) {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter(
      (chat) =>
        chat &&
        typeof chat.id === "string" &&
        typeof chat.traditionSlug === "string" &&
        Array.isArray(chat.messages) &&
        chat.messages.every(
          (message) =>
            message &&
            (message.role === "user" || message.role === "assistant") &&
            typeof message.content === "string" &&
            (typeof message.id === "string" || typeof message.id === "number")
        )
    );
  } catch (error) {
    console.error("Could not read saved chat history.", error);
    return [];
  }
}

function getChatPath(traditionSlug, textId) {
  return `/chat/${traditionSlug}${textId ? `/${textId}` : ""}`;
}

function groupChatHistory(chats) {
  const groups = [
    { title: "Today", chats: [] },
    { title: "Previous 7 days", chats: [] },
    { title: "Earlier", chats: [] },
  ];
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  chats.forEach((chat) => {
    const date = new Date(chat.updatedAt);
    const chatDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const daysAgo = Number.isNaN(chatDay) ? Infinity : Math.floor((today - chatDay) / 86400000);
    const groupIndex = daysAgo <= 0 ? 0 : daysAgo < 7 ? 1 : 2;
    groups[groupIndex].chats.push(chat);
  });

  return groups.filter((group) => group.chats.length);
}

function getSavedChatSettings() {
  const saved = localStorage.getItem(CHAT_SETTINGS_KEY);
  if (!saved) return DEFAULT_CHAT_SETTINGS;

  try {
    const parsed = JSON.parse(saved);
    return {
      appearance: parsed.appearance === "dark" ? "dark" : "light",
      sendOnEnter: parsed.sendOnEnter !== false,
      showSources: parsed.showSources !== false,
    };
  } catch {
    return DEFAULT_CHAT_SETTINGS;
  }
}

function renderInlineMarkdown(text, isDark) {
  const tokenPattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;
  return text.split(tokenPattern).map((part, index) => {
    if (!part) return null;
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return <strong key={index} className="font-semibold">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={index} className={`rounded px-1.5 py-0.5 text-[0.9em] ${isDark ? "bg-white/10" : "bg-slate-100"}`}>{part.slice(1, -1)}</code>;
    }
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

function renderAssistantContent(content, isDark) {
  const blocks = [];
  let paragraph = [];
  let list = [];
  let listType = null;
  const lines = content
    .replace(/^[ \t]*---+[ \t]*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .split(/\r?\n/);

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(
      <p key={`p-${blocks.length}`} className="whitespace-pre-wrap">
        {paragraph.map((line, index) => (
          <span key={index}>{index > 0 && <br />}{renderInlineMarkdown(line, isDark)}</span>
        ))}
      </p>
    );
    paragraph = [];
  };

  const flushList = () => {
    if (!list.length) return;
    const ListTag = listType === "ordered" ? "ol" : "ul";
    blocks.push(
      <ListTag
        key={`list-${blocks.length}`}
        className={`space-y-1.5 pl-6 ${listType === "ordered" ? "list-decimal" : "list-disc"}`}
      >
        {list.map((item, index) => <li key={index}>{renderInlineMarkdown(item, isDark)}</li>)}
      </ListTag>
    );
    list = [];
    listType = null;
  };

  lines.forEach((line, lineIndex) => {
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    const unorderedItem = line.match(/^\s*[-*+]\s+(.+)$/);
    const orderedItem = line.match(/^\s*\d+[.)]\s+(.+)$/);
    const quote = line.match(/^\s*>\s?(.*)$/);
    const tableRow = line.includes("|") ? line.split("|").map((cell) => cell.trim()).filter(Boolean) : null;
    const nextLine = lines[lineIndex + 1] || "";
    const previousLine = lines[lineIndex - 1] || "";
    const isTableSeparator = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(nextLine);

    if (!line.trim()) {
      flushParagraph();
      flushList();
      return;
    }

    if (
      tableRow &&
      lineIndex > 0 &&
      (previousLine.includes("|") || /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(line))
    ) {
      return;
    }

    if (tableRow && isTableSeparator) {
      flushParagraph();
      flushList();
      const followingRows = [];
      for (let rowIndex = lineIndex + 2; rowIndex < lines.length; rowIndex += 1) {
        const rowLine = lines[rowIndex];
        if (!rowLine.includes("|")) break;
        followingRows.push(rowLine.split("|").map((cell) => cell.trim()).filter(Boolean));
      }
      blocks.push(
        <div key={`table-${blocks.length}`} className="overflow-x-auto">
          <table className={`w-full border-collapse text-sm ${isDark ? "text-slate-300" : "text-slate-700"}`}>
            <thead>
              <tr>
                {tableRow.map((cell, cellIndex) => (
                  <th key={cellIndex} className={`border-b px-3 py-2 text-left text-xs font-semibold ${isDark ? "border-white/10" : "border-slate-200"}`}>
                    {renderInlineMarkdown(cell, isDark)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {followingRows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className={`align-top border-b px-3 py-2.5 ${isDark ? "border-white/10" : "border-slate-200"}`}>
                      {renderInlineMarkdown(cell, isDark)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      return;
    }

    if (tableRow && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(line)) {
      return;
    }

    if (heading) {
      flushParagraph();
      flushList();
      const HeadingTag = heading[1].length === 1 ? "h3" : "h4";
      blocks.push(
        <HeadingTag key={`h-${blocks.length}`} className="font-semibold leading-6">
          {renderInlineMarkdown(heading[2], isDark)}
        </HeadingTag>
      );
      return;
    }

    if (unorderedItem || orderedItem) {
      flushParagraph();
      const nextListType = orderedItem ? "ordered" : "unordered";
      if (listType && listType !== nextListType) flushList();
      listType = nextListType;
      list.push((unorderedItem || orderedItem)[1]);
      return;
    }

    flushList();
    if (quote) {
      flushParagraph();
      blocks.push(
        <blockquote key={`q-${blocks.length}`} className={`border-l-2 pl-4 italic ${isDark ? "border-[#6b927f] text-slate-300" : "border-[#6b927f] text-slate-600"}`}>
          {renderInlineMarkdown(quote[1], isDark)}
        </blockquote>
      );
      return;
    }
    paragraph.push(line);
  });

  flushParagraph();
  flushList();
  return <div className="space-y-3">{blocks}</div>;
}

export default function ScriptureChat() {
  const { tradition, textId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialConversationId] = useState(createChatId);
  const conversationId = searchParams.get("conversation") || initialConversationId;
  const scripture = scriptureInfo[textId];

  useEffect(() => {
    if (searchParams.get("conversation")) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("conversation", conversationId);
    setSearchParams(nextParams, { replace: true });
  }, [conversationId, searchParams, setSearchParams]);

  if (!textId) {
    return (
      <TraditionChat
        key={`${tradition}:${conversationId}`}
        traditionSlug={tradition}
        conversationId={conversationId}
      />
    );
  }

  if (!scripture) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f6f3] px-6">
        <div className="flex max-w-sm flex-col items-center text-center">
          <BookOpenIcon className="h-10 w-10 text-slate-300" />
          <p className="mt-4 font-medium text-slate-700">We couldn’t find this text.</p>
          <button onClick={() => navigate("/chat")} className="mt-5 rounded-full bg-[#17362d] px-5 py-3 text-sm font-medium text-white hover:bg-[#20483c]">
            Return to chat
          </button>
        </div>
      </div>
    );
  }

  return (
    <ScriptureChatView
      key={`${textId}:${conversationId}`}
      traditionSlug={tradition}
      textId={textId}
      conversationId={conversationId}
      scripture={scripture}
    />
  );
}

function TraditionChat({ traditionSlug, conversationId }) {
  const { data: traditionInfo } = useFetch(
    () => libraryApi.getTraditionBySlug(traditionSlug),
    [traditionSlug]
  );
  const exampleScripture = Object.values(scriptureInfo).find(
    (item) => item.traditionSlug === traditionSlug
  );

  if (!exampleScripture) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f6f3] px-6">
        <div className="flex max-w-sm flex-col items-center text-center">
          <BookOpenIcon className="h-10 w-10 text-slate-300" />
          <p className="mt-4 font-medium text-slate-700">We couldn’t find this tradition.</p>
        </div>
      </div>
    );
  }

  return (
    <ScriptureChatView
      traditionSlug={traditionSlug}
      textId={null}
      conversationId={conversationId}
      traditionInfo={traditionInfo}
      scripture={null}
      exampleScripture={exampleScripture}
    />
  );
}

function ScriptureChatView({
  traditionSlug,
  textId,
  conversationId,
  traditionInfo,
  scripture,
  exampleScripture = scripture,
}) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const chatTraditionSlug = scripture?.traditionSlug ?? traditionSlug;
  const traditionName = scripture?.tradition ?? exampleScripture.tradition;
  const chatTitle = scripture?.title ?? traditionInfo?.name ?? `${traditionName} Scriptures`;
  const historyStorageKey = `${CHAT_HISTORY_KEY}:${user?.email?.toLowerCase() || "anonymous"}`;
  const [savedConversation] = useState(() =>
    readChatHistory(historyStorageKey).find((chat) => chat.id === conversationId)
  );
  const [messages, setMessages] = useState(() => savedConversation?.messages || [{
      id: "welcome",
      role: "assistant",
      isWelcome: true,
      content: scripture
        ? `I'm here to help you explore the wisdom of "${scripture.title}". Feel free to ask any questions about this scripture or how its teachings might apply to your life. What would you like to understand better?`
        : `I'm here to help you explore the wisdom of ${traditionName} scriptures. Ask a question about their teachings and how they might apply to your life.`,
  }]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [history, setHistory] = useState(() => readChatHistory(historyStorageKey));
  const [historySearch, setHistorySearch] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [scripturePickerOpen, setScripturePickerOpen] = useState(false);
  const [scriptureSearch, setScriptureSearch] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState(getSavedChatSettings);
  const [copiedMessageId, setCopiedMessageId] = useState(null);
  const [copyFailedMessageId, setCopyFailedMessageId] = useState(null);
  const isDark = settings.appearance === "dark";
  const bottomRef = useRef(null);
  const availableScriptures = Object.entries(scriptureInfo).filter(([, item]) =>
    `${item.title} ${item.tradition}`.toLowerCase().includes(scriptureSearch.trim().toLowerCase())
  );
  const filteredHistory = history.filter((chat) =>
    `${chat.title || ""} ${chat.traditionName || ""} ${scriptureInfo[chat.textId]?.title || ""}`
      .toLowerCase()
      .includes(historySearch.trim().toLowerCase())
  );
  const historyGroups = groupChatHistory(filteredHistory);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const saveConversation = (conversationMessages) => {
    const firstQuestion = conversationMessages.find((message) => message.role === "user");
    if (!firstQuestion) return;

    const title = firstQuestion.content.trim().replace(/\s+/g, " ");
    const chat = {
      id: conversationId,
      title: title.length > 48 ? `${title.slice(0, 48)}…` : title,
      traditionSlug: chatTraditionSlug,
      traditionName,
      textId,
      messages: conversationMessages,
      updatedAt: new Date().toISOString(),
    };

    try {
      const nextHistory = [
        chat,
        ...readChatHistory(historyStorageKey).filter((item) => item.id !== conversationId),
      ].slice(0, CHAT_HISTORY_LIMIT);
      localStorage.setItem(historyStorageKey, JSON.stringify(nextHistory));
      setHistory(nextHistory);
      setHistoryError("");
    } catch (error) {
      console.error("Could not save chat history.", error);
      setHistoryError("This conversation could not be saved in this browser.");
    }
  };

  useEffect(() => {
    localStorage.setItem(CHAT_SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    if (!settingsOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [settingsOpen]);

  const requestAnswer = async (text, previousMessages) => {
    try {
      const res = await api.post(`/chat/${chatTraditionSlug}`, {
        message: text,
        tradition: chatTraditionSlug,
      });

      const nextMessages = [
        ...previousMessages,
        {
          id: Date.now() + 1,
          role: "assistant",
          content: res.data.content,
          sources: res.data.sources,
          insightSaved: res.data.insightSaved,
          question: text,
        },
      ];
      setMessages(nextMessages);
      saveConversation(nextMessages);
    } catch {
      const nextMessages = [
        ...previousMessages,
        {
          id: Date.now() + 1,
          role: "assistant",
          content: "Something went wrong. Please try again.",
          question: text,
          isError: true,
        },
      ];
      setMessages(nextMessages);
      saveConversation(nextMessages);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    const nextMessages = [...messages, { id: Date.now(), role: "user", content: text }];
    setMessages(nextMessages);
    setInput("");
    setSending(true);
    saveConversation(nextMessages);
    await requestAnswer(text, nextMessages);
  };

  const handleRetry = async (failedMessage) => {
    if (sending || !failedMessage.question) return;
    const nextMessages = messages.filter((message) => message.id !== failedMessage.id);
    setMessages(nextMessages);
    setSending(true);
    await requestAnswer(failedMessage.question, nextMessages);
  };

  const handleCopy = async (message) => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMessageId(message.id);
      setCopyFailedMessageId(null);
      window.setTimeout(() => setCopiedMessageId(null), 2000);
    } catch {
      setCopyFailedMessageId(message.id);
      setCopiedMessageId(null);
    }
  };

  const startNewChat = () => {
    setInput("");
    setMobileSidebarOpen(false);
    navigate(`${getChatPath(chatTraditionSlug, textId)}?conversation=${createChatId()}`);
  };

  const selectScripture = (selectedTextId, selectedScripture) => {
    navigate(`${getChatPath(selectedScripture.traditionSlug, selectedTextId)}?conversation=${conversationId}`);
    setScripturePickerOpen(false);
    setScriptureSearch("");
    setMobileSidebarOpen(false);
  };

  const openConversation = (chat) => {
    navigate(`${getChatPath(chat.traditionSlug, chat.textId)}?conversation=${chat.id}`);
    setMobileSidebarOpen(false);
  };

  const deleteConversation = (chat) => {
    try {
      const nextHistory = readChatHistory(historyStorageKey).filter((item) => item.id !== chat.id);
      localStorage.setItem(historyStorageKey, JSON.stringify(nextHistory));
      setHistory(nextHistory);
      setHistoryError("");
      if (chat.id === conversationId) {
        navigate(`${getChatPath(chatTraditionSlug, textId)}?conversation=${createChatId()}`);
      }
    } catch (error) {
      console.error("Could not delete saved chat history.", error);
      setHistoryError("This conversation could not be removed from this browser.");
    }
  };

  const handleSignOut = () => {
    logout();
    navigate("/welcome", { replace: true });
  };

  return (
    <div className={`flex h-dvh min-h-0 min-w-0 overflow-hidden ${isDark ? "bg-[#090909] text-slate-100" : "bg-white text-slate-900"}`}>
      {mobileSidebarOpen && (
        <button
          type="button"
          aria-label="Close conversation menu"
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/25 backdrop-blur-sm lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(282px,100vw)] flex-col border-r transition-transform duration-300 lg:static lg:z-auto lg:w-[282px] lg:shrink-0 lg:translate-x-0 ${
          mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
        } ${desktopSidebarOpen ? "lg:flex" : "lg:hidden"} ${
          isDark
            ? "border-white/10 bg-[#111111] text-white"
            : "border-slate-200 bg-white text-slate-900"
        }`}
      >
        <div className="flex h-16 items-center justify-between px-5">
          <button onClick={() => navigate("/")} className="flex items-center gap-2.5" aria-label="Go to GyanSetu home">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#17362d] text-[11px] font-semibold tracking-[0.08em] text-white">GS</span>
            <span className={`text-[15px] font-semibold tracking-tight ${isDark ? "text-white" : "text-slate-950"}`}>GyanSetu</span>
          </button>
          <button
            type="button"
            onClick={() => setDesktopSidebarOpen(false)}
            className={`hidden h-9 w-9 items-center justify-center rounded-lg lg:flex ${isDark ? "text-slate-400 hover:bg-white/10 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"}`}
            aria-label="Close conversation sidebar"
            title="Close sidebar"
          >
            <MenuIcon className="h-5 w-5" />
          </button>
          <button onClick={() => setMobileSidebarOpen(false)} className={`rounded-lg p-2 lg:hidden ${isDark ? "text-white/60 hover:bg-white/10 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"}`} aria-label="Close menu">
            <span className="block text-lg leading-none">×</span>
          </button>
        </div>

        <div className="px-3 pb-4">
          <button
            type="button"
            onClick={startNewChat}
            className={`group flex h-14 w-full items-center gap-3 rounded-xl px-3.5 text-left transition-all duration-200 ${
              isDark
                ? "border border-white/10 bg-[#171717] text-white shadow-[0_8px_24px_rgba(0,0,0,0.18)] hover:border-white/20 hover:bg-[#202020]"
                : "bg-[#17362d] text-white shadow-[0_8px_20px_rgba(23,54,45,0.16)] hover:-translate-y-0.5 hover:bg-[#20483c] hover:shadow-[0_10px_24px_rgba(23,54,45,0.22)]"
            }`}
          >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-[1.04] ${
              isDark
                ? "border border-white/10 bg-white/10 text-slate-100"
                : "bg-white/12 text-white"
            }`}>
              <MessageIcon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">New chat</span>
              <span className={`mt-0.5 block text-[11px] ${isDark ? "text-slate-500" : "text-white/65"}`}>
                Start a fresh conversation
              </span>
            </span>
            <span className={`text-lg transition-transform duration-200 group-hover:translate-x-0.5 ${isDark ? "text-slate-500" : "text-white/70"}`} aria-hidden="true">
              →
            </span>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3">
          <div className="px-1 pt-2">
            <label htmlFor="chat-history-search" className="sr-only">Search chat history</label>
            <input
              id="chat-history-search"
              type="search"
              value={historySearch}
              onChange={(event) => setHistorySearch(event.target.value)}
              placeholder="Search conversations"
              className={`w-full rounded-lg border px-3 py-2.5 text-xs outline-none ${
                isDark
                  ? "border-white/10 bg-white/8 text-white placeholder:text-white/40 focus:border-white/30"
                  : "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:border-slate-400"
              }`}
            />
            <p className={`px-2 pb-2 pt-4 text-[11px] font-medium ${isDark ? "text-slate-500" : "text-slate-400"}`}>
              Recent conversations
            </p>
            {historyGroups.map((group) => (
              <div key={group.title} className="mb-4">
                <p className={`px-2 pb-1.5 text-[10px] font-medium ${isDark ? "text-white/40" : "text-slate-400"}`}>{group.title}</p>
                <div className="space-y-1">
                  {group.chats.map((chat) => (
                    <div key={chat.id} className="group flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openConversation(chat)}
                        aria-current={chat.id === conversationId ? "page" : undefined}
                        className={`min-w-0 flex-1 rounded-lg px-2.5 py-2.5 text-left text-xs transition ${
                          chat.id === conversationId
                            ? isDark
                              ? "bg-white/12 text-white"
                              : "bg-slate-100 text-slate-900"
                            : isDark
                              ? "text-white/75 hover:bg-white/8 hover:text-white"
                              : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
                        }`}
                      >
                        <span className="block truncate font-medium">{chat.title || "New conversation"}</span>
                        <span className={`mt-1 block truncate text-[10px] ${isDark ? "text-white/40" : "text-slate-400"}`}>
                          {chat.textId ? scriptureInfo[chat.textId]?.title || chat.traditionName : `${chat.traditionName} Scriptures`}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteConversation(chat)}
                        aria-label={`Delete ${chat.title || "conversation"}`}
                        title="Delete conversation"
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base opacity-100 transition hover:bg-red-50 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 ${
                          isDark ? "text-white/35" : "text-slate-400"
                        }`}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {filteredHistory.length === 0 && (
              <p className={`px-2 py-3 text-xs leading-5 ${isDark ? "text-white/50" : "text-slate-500"}`}>
                {historySearch ? "No conversations match your search." : "Your conversations will appear here."}
              </p>
            )}
            {historyError && (
              <p role="status" className={`px-2 py-2 text-xs leading-5 ${isDark ? "text-rose-300" : "text-rose-600"}`}>
                {historyError}
              </p>
            )}
            <p className={`px-2 pb-2 text-[10px] ${isDark ? "text-slate-600" : "text-slate-400"}`}>History is saved in this browser.</p>
          </div>

          <div className={`mt-6 border-t pt-5 ${isDark ? "border-white/10" : "border-slate-200"}`}>
            <button
              type="button"
              onClick={() => setScripturePickerOpen((open) => !open)}
              aria-expanded={scripturePickerOpen}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left text-sm font-medium transition ${
                isDark ? "text-white/85 hover:bg-white/8 hover:text-white" : "text-slate-700 hover:bg-slate-100 hover:text-slate-950"
              }`}
            >
              <span className="flex items-center gap-3">
                <BookOpenIcon className="h-4 w-4" />
                Add a scripture
              </span>
              <span className="text-lg text-white/50">{scripturePickerOpen ? "−" : "+"}</span>
            </button>

            {scripturePickerOpen && (
              <div className="mt-2 px-2">
                <input
                  type="search"
                  aria-label="Search scriptures"
                  value={scriptureSearch}
                  onChange={(event) => setScriptureSearch(event.target.value)}
                  placeholder="Search texts or traditions"
                  className={`w-full rounded-lg border px-3 py-2.5 text-xs outline-none ${
                    isDark
                      ? "border-white/10 bg-white/8 text-white placeholder:text-white/40 focus:border-white/30"
                      : "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:border-slate-400"
                  }`}
                />
                <div className="mt-2 max-h-52 space-y-1 overflow-y-auto">
                  {availableScriptures.map(([textId, item]) => (
                    <button
                      key={textId}
                      type="button"
                      onClick={() => selectScripture(textId, item)}
                      className={`w-full rounded-lg px-3 py-2 text-left transition ${
                        isDark ? "hover:bg-white/10" : "hover:bg-slate-100"
                      }`}
                    >
                      <span className={`block truncate text-xs font-medium ${isDark ? "text-white/90" : "text-slate-800"}`}>{item.title}</span>
                      <span className={`mt-0.5 block text-[10px] ${isDark ? "text-white/50" : "text-slate-400"}`}>{item.tradition}</span>
                    </button>
                  ))}
                  {availableScriptures.length === 0 && (
                    <p className="px-3 py-3 text-xs text-white/55">No scriptures match that search.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className={`mx-3 mb-3 flex items-center gap-2 rounded-xl border p-2 ${
          isDark ? "border-white/10" : "border-slate-200"
        }`}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e6a85a] text-sm font-semibold text-[#17362d]">
            {user?.initial || user?.name?.charAt(0)?.toUpperCase() || "G"}
          </span>
          <div className="min-w-0 flex-1">
            <p className={`truncate text-xs font-medium ${isDark ? "text-white" : "text-slate-900"}`}>{user?.name || "Your account"}</p>
            <p className={`truncate text-[10px] ${isDark ? "text-white/50" : "text-slate-500"}`}>{user?.email || "GyanSetu member"}</p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
            title="Settings"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition ${
              isDark ? "text-white/65 hover:bg-white/10 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <SettingsIcon className="h-5 w-5" />
          </button>
        </div>
      </aside>

      <main className={`flex min-w-0 flex-1 flex-col ${isDark ? "bg-[#090909]" : "bg-white"}`}>
        <header className={`flex h-16 shrink-0 items-center border-b px-3 backdrop-blur sm:px-6 ${isDark ? "border-white/10 bg-[#111111]/95" : "border-slate-200/80 bg-white"}`}>
          <button
            type="button"
            onClick={() => {
              if (window.matchMedia("(min-width: 1024px)").matches) {
                setDesktopSidebarOpen(true);
              } else {
                setMobileSidebarOpen(true);
              }
            }}
            className={`mr-3 h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
              desktopSidebarOpen ? "flex lg:hidden" : "flex lg:flex"
            } ${isDark ? "border-white/15 text-slate-300 hover:bg-white/5" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
            aria-label="Open conversation sidebar"
            title="Open sidebar"
          >
            <MenuIcon className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className={`truncate text-sm font-semibold sm:text-[15px] ${isDark ? "text-slate-100" : "text-slate-900"}`}>{chatTitle}</h1>
            <p className={`mt-0.5 truncate text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>{traditionName} · Scripture-guided chat</p>
          </div>
        </header>

        <section aria-label={`Chat about ${chatTitle}`} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-8 sm:py-8">
              {messages.map((message) => (
                <ChatBubble
                  key={message.id}
                  message={message}
                  isDark={isDark}
                  showSources={settings.showSources}
                  copied={copiedMessageId === message.id}
                  copyFailed={copyFailedMessageId === message.id}
                  onCopy={handleCopy}
                  onRetry={handleRetry}
                />
              ))}

              {sending && (
                <div className="mt-6 flex">
                  <div className={`flex items-center gap-1.5 rounded-lg border px-3 py-2.5 ${isDark ? "border-white/10 bg-[#111111]" : "border-slate-200 bg-slate-50"}`}>
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#6b927f]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#6b927f] [animation-delay:0.12s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#6b927f] [animation-delay:0.24s]" />
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          </div>

          <div className={`shrink-0 border-t px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4 ${isDark ? "border-white/10 bg-[#090909]" : "border-slate-200/70 bg-white"}`}>
            <form onSubmit={handleSend} className="mx-auto max-w-3xl">
              <div className={`flex items-end gap-2 rounded-xl border p-2 transition focus-within:border-[#6b927f] focus-within:ring-2 focus-within:ring-[#6b927f]/10 ${isDark ? "border-white/15 bg-[#111111]" : "border-slate-300 bg-white shadow-[0_4px_16px_rgba(15,23,42,0.06)]"}`}>
                <textarea
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      (settings.sendOnEnter && e.key === "Enter" && !e.shiftKey) ||
                      (!settings.sendOnEnter && e.key === "Enter" && (e.ctrlKey || e.metaKey))
                    ) {
                      e.preventDefault();
                      handleSend(e);
                    }
                  }}
                  aria-label={`Ask a question about ${chatTitle}`}
                  placeholder="Ask a question..."
                  className={`max-h-32 min-h-11 flex-1 resize-none bg-transparent px-3 py-3 text-[15px] outline-none placeholder:text-slate-400 ${isDark ? "text-slate-100" : "text-slate-800"}`}
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim()}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#17362d] text-lg text-white transition hover:bg-[#20483c] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                  aria-label="Send message"
                >
                  ↑
                </button>
              </div>
              <p className={`mt-2 hidden text-center text-[10px] sm:block ${isDark ? "text-slate-500" : "text-slate-400"}`}>
                {settings.sendOnEnter ? "Enter to send · Shift + Enter for a new line" : "Ctrl + Enter to send · Enter for a new line"} · Scripture-guided responses may contain inaccuracies.
              </p>
            </form>
          </div>
        </section>
      </main>

      {settingsOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm">
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            onClick={() => setSettingsOpen(false)}
            aria-label="Close settings"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-settings-title"
            className={`relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border p-5 shadow-xl sm:p-7 ${isDark ? "border-white/10 bg-[#111111] text-slate-100" : "border-slate-200 bg-white text-slate-900"}`}
          >
            <header className="flex items-start justify-between gap-4">
              <div>
                <h2 id="chat-settings-title" className="text-xl font-semibold">Settings</h2>
                <p className={`mt-1 text-sm ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                  Make the chat feel right for you.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className={`flex h-9 w-9 items-center justify-center rounded-full text-xl ${isDark ? "text-slate-400 hover:bg-white/10" : "text-slate-500 hover:bg-slate-100"}`}
                aria-label="Close settings"
              >
                ×
              </button>
            </header>

            <div className={`mt-6 divide-y ${isDark ? "divide-white/10" : "divide-slate-100"}`}>
              <div className="py-5 first:pt-0">
                <p className="text-sm font-semibold">Appearance</p>
                <p className={`mt-1 text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                  Choose the chat color theme.
                </p>
                <div className={`mt-3 grid grid-cols-2 rounded-xl border p-1 ${isDark ? "border-white/10 bg-[#090909]" : "border-slate-200 bg-slate-100"}`}>
                  {["light", "dark"].map((appearance) => (
                    <button
                      key={appearance}
                      type="button"
                      onClick={() => setSettings((current) => ({ ...current, appearance }))}
                      aria-pressed={settings.appearance === appearance}
                      className={`rounded-lg px-4 py-2 text-center text-sm font-medium capitalize transition ${
                        settings.appearance === appearance
                          ? isDark
                            ? "bg-[#263d34] text-white shadow-sm"
                            : "bg-white text-slate-900 shadow-sm"
                          : isDark
                            ? "text-slate-400 hover:text-white"
                            : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      {appearance}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-4 py-5">
                <span>
                  <span className="block text-sm font-semibold">Send with Enter</span>
                  <span className={`mt-1 block text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                    Turn off to use Enter for new lines.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.sendOnEnter}
                  onChange={(event) => setSettings((current) => ({ ...current, sendOnEnter: event.target.checked }))}
                  className="h-4 w-4 accent-[#23614b]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-4 py-5">
                <span>
                  <span className="block text-sm font-semibold">Show scripture sources</span>
                  <span className={`mt-1 block text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                    Display source titles below responses.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={settings.showSources}
                  onChange={(event) => setSettings((current) => ({ ...current, showSources: event.target.checked }))}
                  className="h-4 w-4 accent-[#23614b]"
                />
              </label>

              <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  <span className="block text-sm font-semibold">Clear conversation</span>
                  <span className={`mt-1 block text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                    Remove the messages from this chat.
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm("Clear all messages in this conversation?")) {
                      startNewChat();
                      setSettingsOpen(false);
                    }
                  }}
                  className={`shrink-0 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${isDark ? "border-white/15 text-slate-200 hover:bg-white/5" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}
                >
                  Clear chat
                </button>
              </div>
            </div>

            <footer className={`mt-1 flex items-center justify-between border-t pt-4 ${isDark ? "border-white/10" : "border-slate-100"}`}>
              <p className={`truncate pr-3 text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}>
                Signed in as {user?.name || user?.email || "GyanSetu member"}
              </p>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50"
              >
                <LogOutIcon className="h-4 w-4" />
                Sign out
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}

function ChatBubble({
  message,
  isDark,
  showSources,
  copied,
  copyFailed,
  onCopy,
  onRetry,
}) {
  const isUser = message.role === "user";

  return (
    <div className={`mb-7 flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[88%] space-y-2.5 sm:max-w-[82%] ${isUser ? "items-end" : "items-start"}`}>
        <div className={`text-[15px] leading-7 ${
          isUser
            ? `rounded-xl px-4 py-3 ${isDark ? "bg-[#242424] text-slate-100" : "bg-[#edf1ed] text-slate-800"}`
            : message.isError
              ? `rounded-xl border px-4 py-3 ${isDark ? "border-red-900/50 bg-red-950/30 text-red-200" : "border-red-200 bg-red-50 text-red-800"}`
              : `px-0 py-1 ${isDark ? "text-slate-200" : "text-slate-700"}`
        }`}>
          {isUser ? message.content : renderAssistantContent(message.content, isDark)}
        </div>

        {/* Source citations */}
        {showSources && message.sources && message.sources.length > 0 && (
          <div className="px-1">
            <p className={`mb-1.5 text-[11px] font-medium uppercase tracking-wide ${isDark ? "text-slate-500" : "text-slate-400"}`}>From these sources</p>
            <div className="flex flex-wrap gap-1.5">
              {message.sources.map((s, i) => (
                <span
                  key={`${s.title}-${i}`}
                  className="inline-block rounded-md border border-emerald-900/10 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-900"
                >
                  {s.title}
                </span>
              ))}
            </div>
          </div>
        )}

        {!isUser && !message.isWelcome && (
          <div className="flex flex-wrap items-center gap-1 px-1 pt-0.5">
            {!message.isError && (
              <button
                type="button"
                onClick={() => onCopy(message)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-xs transition ${
                  isDark ? "text-slate-400 hover:bg-white/8 hover:text-slate-100" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                }`}
                aria-label={copyFailed ? "Could not copy response" : copied ? "Response copied" : "Copy response"}
                title={copyFailed ? "Could not copy response" : copied ? "Copied" : "Copy"}
              >
                <CopyIcon className="h-3.5 w-3.5" />
                {copyFailed ? "Copy failed" : copied ? "Copied" : "Copy"}
              </button>
            )}
            {message.isError && (
              <button
                type="button"
                onClick={() => onRetry(message)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-xs transition ${
                  isDark ? "text-slate-400 hover:bg-white/8 hover:text-slate-100" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                }`}
              >
                <RetryIcon className="h-3.5 w-3.5" />
                Retry
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}