"use client";

import { useRef, useState, type FormEvent } from "react";
import type { DayCard } from "../lib/day-card-types.ts";
import { parseTripRequest } from "../lib/parse-trip-request.ts";
import { EmptyDayCard } from "./day-cards/EmptyDayCard.tsx";
import {
  DayCardSkeleton,
  FilledDayCard,
} from "./day-cards/FilledDayCard.tsx";

interface ChatItineraryClientProps {
  snapshotMinDate: string;
  snapshotMaxDate: string;
}

interface DaySlot {
  dayNumber: number;
  date?: string;
  card: DayCard | null;
}

function enumerateDates(start: string, end: string): string[] {
  if (!start || !end || start > end) return [];
  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cursor.getTime() <= last.getTime() && dates.length < 14) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function ChatItineraryClient({
  snapshotMinDate,
  snapshotMaxDate,
}: ChatItineraryClientProps) {
  const [userMessage, setUserMessage] = useState("");
  const [slots, setSlots] = useState<DaySlot[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rejectedWarnings, setRejectedWarnings] = useState<string[]>([]);
  const [submittedSummary, setSubmittedSummary] = useState<string | null>(null);

  const messageRef = useRef<HTMLTextAreaElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const focusTextBox = () => {
    messageRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    messageRef.current?.focus();
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setRejectedWarnings([]);

    const trimmed = userMessage.trim();
    if (!trimmed) {
      setErrorMessage("Please describe your Kyoto trip request.");
      messageRef.current?.focus();
      return;
    }

    const parsed = parseTripRequest(trimmed);
    const dates =
      parsed.tripStart && parsed.tripEnd
        ? enumerateDates(parsed.tripStart, parsed.tripEnd)
        : [];

    if (dates.length === 0) {
      setErrorMessage(
        `Please include your trip dates in the message (snapshot spans ${snapshotMinDate} to ${snapshotMaxDate}, e.g. "Two of us in Gion 15-17 Dec").`
      );
      messageRef.current?.focus();
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Immediately show one full-height skeleton placeholder per trip day.
    const initialSlots: DaySlot[] = dates.map((date, idx) => ({
      dayNumber: idx + 1,
      date,
      card: null,
    }));
    setSlots(initialSlots);
    setIsStreaming(true);
    setSubmittedSummary(
      `${dates.length} day${dates.length === 1 ? "" : "s"} · ${
        parsed.guests
      } guest${parsed.guests === 1 ? "" : "s"} · ${
        parsed.neighborhood ?? "Kyoto"
      }`
    );

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userMessage: trimmed }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let serverError = `Request failed (${response.status})`;
        try {
          const data = (await response.json()) as { error?: string };
          if (data.error) serverError = data.error;
        } catch {
          // Keep generic message when error body is not JSON.
        }
        setSlots([]);
        setErrorMessage(serverError);
        return;
      }

      if (!response.body) {
        setSlots([]);
        setErrorMessage("Streaming response body was unavailable.");
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handleLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line) return;

        let parsedLine: Record<string, unknown>;
        try {
          parsedLine = JSON.parse(line) as Record<string, unknown>;
        } catch {
          setRejectedWarnings((prev) => [
            ...prev,
            "Skipped a malformed NDJSON line.",
          ]);
          return;
        }

        if (parsedLine.status === "filled" || parsedLine.status === "empty") {
          const card = parsedLine as unknown as DayCard;
          setSlots((prev) => {
            const next = [...prev];
            const dateMatchIndex = next.findIndex(
              (s) => s.card === null && s.date === card.date
            );
            const fallbackIndex = next.findIndex((s) => s.card === null);
            const targetIndex =
              dateMatchIndex !== -1 ? dateMatchIndex : fallbackIndex;

            if (targetIndex !== -1) {
              next[targetIndex] = {
                ...next[targetIndex],
                date: card.date,
                card,
              };
            } else {
              next.push({
                dayNumber: next.length + 1,
                date: card.date,
                card,
              });
            }
            return next;
          });
        } else if (parsedLine.status === "rejected") {
          const msg =
            typeof parsedLine.error === "string"
              ? parsedLine.error
              : "A streamed day card failed snapshot validation.";
          setRejectedWarnings((prev) => [...prev, msg]);
        } else if (parsedLine.status === "error") {
          const msg =
            typeof parsedLine.error === "string"
              ? parsedLine.error
              : "Streaming error occurred.";
          setErrorMessage(msg);
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIndex = buffer.indexOf("\n");
        while (newlineIndex !== -1) {
          const line = buffer.slice(0, newlineIndex);
          buffer = buffer.slice(newlineIndex + 1);
          handleLine(line);
          newlineIndex = buffer.indexOf("\n");
        }
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        handleLine(buffer);
      }

      // Drop any remaining skeletons if the stream closed early.
      setSlots((prev) => prev.filter((slot) => slot.card !== null));
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setSlots([]);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Network error while streaming day cards."
      );
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[560px] flex-col gap-4 px-4 py-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-[18px]/[24px] font-semibold text-[#222222]">
          Kyoto Trip Chat
        </h1>
        <p className="text-[13px]/[18px] font-normal text-[#6A6A6A]">
          Grounded strictly in the 14 Dec 2026 Kyoto snapshot ({snapshotMinDate}{" "}
          to {snapshotMaxDate}). Day cards stream as NDJSON one at a time.
        </p>
      </header>

      <section
        aria-label="Trip request form"
        className="rounded-xl bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[13px]/[18px] font-normal text-[#6A6A6A]">
              Message
            </span>
            <textarea
              ref={messageRef}
              rows={3}
              value={userMessage}
              onChange={(e) => setUserMessage(e.target.value)}
              placeholder="e.g. Two of us in Gion 15-17 Dec, we want temples and a cheap machiya"
              required
              className="rounded-lg border border-[#DDDDDD] bg-white px-3 py-2 text-[15px]/[20px] text-[#222222] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF385C]"
            />
          </label>

          <button
            type="submit"
            disabled={isStreaming}
            className="min-h-[44px] w-full rounded-lg bg-[#FF385C] px-4 py-2 text-[15px]/[20px] font-semibold text-white transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF385C] focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {isStreaming ? "Streaming day cards..." : "Stream day cards"}
          </button>
        </form>
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-[#DDDDDD] bg-white p-4 text-[13px]/[18px] text-[#E00B41] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
        >
          {errorMessage}
        </div>
      )}

      {rejectedWarnings.length > 0 && (
        <div
          role="status"
          className="rounded-xl border border-dashed border-[#DDDDDD] bg-[#F7F7F7] p-4 text-[13px]/[18px] text-[#6A6A6A]"
        >
          <p className="font-medium text-[#222222]">
            {rejectedWarnings.length} invalid line
            {rejectedWarnings.length === 1 ? "" : "s"} rejected by snapshot
            validator
          </p>
          <ul className="mt-1 list-disc pl-4">
            {rejectedWarnings.slice(0, 3).map((warning, idx) => (
              <li key={idx}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {submittedSummary && (
        <p className="text-[13px]/[18px] font-normal text-[#6A6A6A]">
          {submittedSummary}
        </p>
      )}

      <section
        aria-label="Streamed itinerary day cards"
        aria-live="polite"
        className="flex flex-col gap-4"
      >
        {slots.map((slot) => {
          if (!slot.card) {
            return (
              <DayCardSkeleton
                key={`skeleton-${slot.dayNumber}-${slot.date ?? "unknown"}`}
                dayNumber={slot.dayNumber}
                date={slot.date}
              />
            );
          }

          if (slot.card.status === "empty") {
            return (
              <EmptyDayCard
                key={`empty-${slot.dayNumber}-${slot.date ?? slot.card.date}`}
                dayNumber={slot.dayNumber}
                card={slot.card}
                onAction={focusTextBox}
              />
            );
          }

          return (
            <FilledDayCard
              key={`filled-${slot.dayNumber}-${slot.date ?? slot.card.date}`}
              dayNumber={slot.dayNumber}
              card={slot.card}
            />
          );
        })}
      </section>
    </main>
  );
}
