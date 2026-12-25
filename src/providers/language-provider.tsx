"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  t as translateText,
  translateToAmharic,
  type AppLanguage,
} from "@/lib/i18n/amharic";

export type { AppLanguage };

const LANG_STORAGE_KEY = "cbcm_lang";
const LANG_COOKIE_NAME = "cbcm_lang";

interface LanguageContextValue {
  lang: AppLanguage;
  isAmharic: boolean;
  mounted: boolean;
  setLang: (lang: AppLanguage) => void;
  toggleLang: () => void;
  t: (text: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "en",
  isAmharic: false,
  mounted: false,
  setLang: () => {},
  toggleLang: () => {},
  t: (text: string) => text,
});

function applyDocumentLang(lang: AppLanguage) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = lang;
}

function readStoredLang(): AppLanguage {
  if (typeof window === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === "am" || saved === "en") return saved;
    const match = document.cookie.match(/(?:^|;\s*)cbcm_lang=(am|en)\b/);
    if (match) return match[1] as AppLanguage;
  } catch {
    // Ignore storage access restrictions
  }
  return "en";
}

function persistLang(lang: AppLanguage) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    document.cookie = `${LANG_COOKIE_NAME}=${lang}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    // Ignore storage access restrictions
  }
}

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "SVG"]);
const TRANSLATED_ATTRS = ["placeholder", "title", "aria-label"] as const;

function shouldSkipElement(el: Element | null): boolean {
  let curr: Element | null = el;
  while (curr) {
    if (SKIP_TAGS.has(curr.tagName)) return true;
    if (
      curr.hasAttribute("data-no-translate") ||
      curr.getAttribute("contenteditable") === "true"
    ) {
      return true;
    }
    curr = curr.parentElement;
  }
  return false;
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [lang, setLangState] = useState<AppLanguage>("en");
  const [mounted, setMounted] = useState(false);

  const originalTextMap = useRef<WeakMap<Text, string>>(new WeakMap());
  const appliedTextMap = useRef<WeakMap<Text, string>>(new WeakMap());
  const trackedTextNodes = useRef<Set<Text>>(new Set());

  const originalAttrMap = useRef<WeakMap<Element, Record<string, string>>>(
    new WeakMap()
  );
  const appliedAttrMap = useRef<WeakMap<Element, Record<string, string>>>(
    new WeakMap()
  );
  const trackedAttrElements = useRef<Set<Element>>(new Set());

  const restoreEnglishDom = useCallback(() => {
    trackedTextNodes.current.forEach((node) => {
      if (!node.isConnected) {
        trackedTextNodes.current.delete(node);
        return;
      }
      const orig = originalTextMap.current.get(node);
      if (orig !== undefined && node.nodeValue !== orig) {
        node.nodeValue = orig;
      }
      appliedTextMap.current.delete(node);
    });
    trackedTextNodes.current.clear();

    trackedAttrElements.current.forEach((el) => {
      if (!el.isConnected) {
        trackedAttrElements.current.delete(el);
        return;
      }
      const origAttrs = originalAttrMap.current.get(el);
      if (origAttrs) {
        for (const attr of TRANSLATED_ATTRS) {
          if (origAttrs[attr] !== undefined && el.getAttribute(attr) !== origAttrs[attr]) {
            el.setAttribute(attr, origAttrs[attr]);
          }
        }
      }
      appliedAttrMap.current.delete(el);
    });
    trackedAttrElements.current.clear();
  }, []);

  const translateDomNode = useCallback((root: Node) => {
    if (typeof document === "undefined") return;

    const processText = (node: Text) => {
      const current = node.nodeValue ?? "";
      if (!current.trim()) return;
      if (shouldSkipElement(node.parentElement)) return;

      const lastApplied = appliedTextMap.current.get(node);
      if (lastApplied !== undefined && current === lastApplied) return;

      const base = originalTextMap.current.get(node);
      // If React changed the underlying text after we translated it, refresh base English
      const sourceText =
        base === undefined || current !== lastApplied ? current : base;
      const translated = translateToAmharic(sourceText);

      if (translated !== sourceText) {
        originalTextMap.current.set(node, sourceText);
        appliedTextMap.current.set(node, translated);
        trackedTextNodes.current.add(node);
        if (node.nodeValue !== translated) {
          node.nodeValue = translated;
        }
      }
    };

    const processAttrs = (el: Element) => {
      if (shouldSkipElement(el)) return;
      for (const attr of TRANSLATED_ATTRS) {
        const currentVal = el.getAttribute(attr);
        if (!currentVal || !currentVal.trim()) continue;

        const applied = appliedAttrMap.current.get(el) || {};
        if (applied[attr] !== undefined && currentVal === applied[attr]) continue;

        const orig = originalAttrMap.current.get(el) || {};
        const sourceVal =
          orig[attr] === undefined || currentVal !== applied[attr]
            ? currentVal
            : orig[attr];
        const translated = translateToAmharic(sourceVal);

        if (translated !== sourceVal) {
          orig[attr] = sourceVal;
          applied[attr] = translated;
          originalAttrMap.current.set(el, orig);
          appliedAttrMap.current.set(el, applied);
          trackedAttrElements.current.add(el);
          if (el.getAttribute(attr) !== translated) {
            el.setAttribute(attr, translated);
          }
        }
      }
    };

    if (root.nodeType === Node.TEXT_NODE) {
      processText(root as Text);
      return;
    }

    if (root.nodeType === Node.ELEMENT_NODE) {
      const el = root as Element;
      if (shouldSkipElement(el)) return;
      processAttrs(el);
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let currentNode: Node | null = walker.currentNode;
    while (currentNode) {
      if (currentNode.nodeType === Node.TEXT_NODE) {
        processText(currentNode as Text);
      } else if (currentNode.nodeType === Node.ELEMENT_NODE) {
        processAttrs(currentNode as Element);
      }
      currentNode = walker.nextNode();
    }
  }, []);

  useEffect(() => {
    const initial = readStoredLang();
    setLangState(initial);
    applyDocumentLang(initial);
    setMounted(true);

    const handleStorage = (event: StorageEvent) => {
      if (event.key === LANG_STORAGE_KEY) {
        const next: AppLanguage = event.newValue === "am" ? "am" : "en";
        setLangState(next);
        applyDocumentLang(next);
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  useEffect(() => {
    if (!mounted || typeof document === "undefined") return;

    if (lang !== "am") {
      restoreEnglishDom();
      return;
    }

    translateDomNode(document.body);

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "characterData") {
          translateDomNode(m.target);
        } else if (m.type === "attributes" && m.target.nodeType === Node.ELEMENT_NODE) {
          translateDomNode(m.target);
        } else if (m.type === "childList") {
          m.addedNodes.forEach((added) => {
            translateDomNode(added);
          });
        }
      }
    });

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["placeholder", "title", "aria-label"],
    });

    return () => observer.disconnect();
  }, [lang, mounted, translateDomNode, restoreEnglishDom]);

  const setLang = useCallback(
    (next: AppLanguage) => {
      setLangState(next);
      applyDocumentLang(next);
      persistLang(next);
      router.refresh();
    },
    [router]
  );

  const toggleLang = useCallback(() => {
    setLang(lang === "am" ? "en" : "am");
  }, [lang, setLang]);

  const t = useCallback(
    (text: string) => translateText(text, lang),
    [lang]
  );

  return (
    <LanguageContext.Provider
      value={{
        lang,
        isAmharic: lang === "am",
        mounted,
        setLang,
        toggleLang,
        t,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
