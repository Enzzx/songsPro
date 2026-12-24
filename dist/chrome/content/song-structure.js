(() => {
  const ns =
    typeof window !== "undefined"
      ? (window.SongsterrHelper = window.SongsterrHelper || {})
      : {};

  const NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];
  const PATTERN_COLOR_COUNT = 8;
  const MAX_UNROLLED_MEASURES = 5000;

  // Chord symbol validation for strict beat.text extraction (avoids prose words)
  const ACCIDENTAL = "(?:#|b|♯|♭)";
  const CHORD_TOKEN =
    "(?:maj|min|m|M|dim|aug|sus|add|°|ø|\\+|-|\\([^)]{1,8}\\)|[#b♯♭]?\\d{1,2}|\\/9)";
  const STRICT_CHORD_RE = new RegExp(
    `^[A-G]${ACCIDENTAL}?${CHORD_TOKEN}*(?:\\/[A-G]${ACCIDENTAL}?)?$`
  );
  const SIMPLE_MAJOR_CHORD_RE = new RegExp(
    `^[A-G]${ACCIDENTAL}?(?:\\/[A-G]${ACCIDENTAL}?)?$`
  );
  const EXPLICIT_CHORD_TOKEN_RE = STRICT_CHORD_RE;

  // Accent-normalized section keywords (PT / EN / ES) for texts shown above tablature lines
  const SECTION_KEYWORD_RE =
    /(?:^|[\s\-_\/:(\[])(?:intro|introducao|introduction|abertura|inicio|estrofe|verso|verse|strophe|pre[\s\-]?refrao|pre[\s\-]?chorus|pre[\s\-]?coro|pre[\s\-]?verse|post[\s\-]?chorus|pos[\s\-]?refrao|refrao|refrain|chorus|coro|transicao|transition|passagem|interludio|interlude|intermission|turnaround|breakdown|break|virada|ponte|bridge|solo|riff|main\s+riff|main\s+theme|tema|theme|hook|instrumental|outro|finalizacao|finale|final|ending|coda|fim|encerramento|reprise|parte|part|secao|section|bloco|entrance|entrada|enters|entra|full\s+band|band\s+in|drums?\s+in|bass\s+in|vamp|tag|build[\s\-]?up|buildup|drop|climax|modulation)(?:$|[\s\-_\/:)\]\d])/i;

  // Playing technique, dynamic, or tone annotations that are NOT section headers
  const TECHNIQUE_TEXT_RE =
    /^(?:palm\s*mute|p\.?\s*m\.?|pm|let\s*ring|clean|dist(?:ortion|orted)?|overdrive|od|crunch|acoustic|fade\s*(?:in|out)|cresc\.?|dim\.?|rit\.?|accel\.?|bpm|capo|tuning|n\.?\s*c\.?|tacet|rest|pause|hold|slide|bend|harm\.?|natural\s*harm\.?|pinch\s*harm\.?|tap(?:ping)?|slap|pop|strum(?:ming)?|pick(?:ing)?|alt(?:ernate)?\s*pick|tremolo|vibrato|vib\.?|whammy|feedback|mute[ds]?|simile|sim\.?|w\/|with|repeat|\d+\s*x|x\s*\d+|play\s*\d+\s*x|cont\.?|ad\s*lib|rubato|staccato|legato|arp\.?|arpeggio|ghost|dead\s*note|open|muted|whisper|shout|falsetto|harmonics?)(?:[\s.,:!?\-–—].*)?$/i;

  const REPEAT_ONLY_TEXT_RE = /^(?:\(?\s*(?:\d+\s*[x×]|[x×]\s*\d+|repeat(?:\s+\d+\s*[x×]?)?)\s*\)?)$/i;

  const CHORD_TEMPLATES = [
    { suffix: "5", intervals: [0, 7], penalty: 0.05 },
    { suffix: "", intervals: [0, 4, 7], penalty: 0.0 },
    { suffix: "m", intervals: [0, 3, 7], penalty: 0.02 },
    { suffix: "sus4", intervals: [0, 5, 7], penalty: 0.14 },
    { suffix: "sus2", intervals: [0, 2, 7], penalty: 0.16 },
    { suffix: "dim", intervals: [0, 3, 6], penalty: 0.2 },
    { suffix: "aug", intervals: [0, 4, 8], penalty: 0.22 },
    { suffix: "7", intervals: [0, 4, 7, 10], penalty: 0.08 },
    { suffix: "maj7", intervals: [0, 4, 7, 11], penalty: 0.09 },
    { suffix: "m7", intervals: [0, 3, 7, 10], penalty: 0.09 },
    { suffix: "m7b5", intervals: [0, 3, 6, 10], penalty: 0.24 },
    { suffix: "6", intervals: [0, 4, 7, 9], penalty: 0.2 },
    { suffix: "m6", intervals: [0, 3, 7, 9], penalty: 0.22 },
    { suffix: "add9", intervals: [0, 2, 4, 7], penalty: 0.18 },
    { suffix: "m(add9)", intervals: [0, 2, 3, 7], penalty: 0.2 },
    // Two-note dyads allowed only when bass === root
    { suffix: "", intervals: [0, 4], penalty: 0.34, requireBassRoot: true },
    { suffix: "m", intervals: [0, 3], penalty: 0.36, requireBassRoot: true }
  ];

  // --- Marker & Measure Helpers --------------------------------------------

  function normalizeLabel(value) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  }

  function stripAccents(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function readBeatTextRaw(beat) {
    if (!beat || typeof beat !== "object" || !beat.text) {
      return "";
    }
    const raw = typeof beat.text === "string" ? beat.text : beat.text.text;
    return normalizeLabel(raw);
  }

  function isPureChordLabel(text) {
    if (!text || /\s/.test(text)) {
      return false;
    }
    return STRICT_CHORD_RE.test(text) || SIMPLE_MAJOR_CHORD_RE.test(text);
  }

  function extractStringFromField(val) {
    if (!val) {
      return "";
    }
    if (typeof val === "string") {
      return normalizeLabel(val);
    }
    if (Array.isArray(val)) {
      for (const item of val) {
        const s = extractStringFromField(item);
        if (s) return s;
      }
      return "";
    }
    if (typeof val === "object") {
      for (const key of ["text", "title", "name", "label", "value", "content"]) {
        if (typeof val[key] === "string") {
          const s = normalizeLabel(val[key]);
          if (s) return s;
        }
      }
    }
    return "";
  }

  function isValidSectionTextCandidate(text, requireKeyword) {
    if (!text || text.length < 2 || text.length > 48) {
      return false;
    }
    if (/^\d+$/.test(text) || /^[\d\s.\-/x×()]+$/i.test(text) || REPEAT_ONLY_TEXT_RE.test(text)) {
      return false;
    }
    if (/^(?:tab|t\s+a\s+b)$/i.test(text)) {
      return false;
    }
    if (isPureChordLabel(text)) {
      return false;
    }
    const normalized = stripAccents(text);
    // Check section keywords BEFORE technique exclusions so labels like
    // "Clean - Verse 1", "Acoustic Intro" or "Distortion Chorus" are kept.
    if (SECTION_KEYWORD_RE.test(normalized)) {
      return true;
    }
    if (requireKeyword) {
      return false;
    }
    if (TECHNIQUE_TEXT_RE.test(normalized)) {
      return false;
    }
    // Avoid picking up lyric fragments ending with punctuation
    if (/[?,;]$/.test(text)) {
      return false;
    }
    const words = text.split(/\s+/).filter(Boolean);
    return text.length <= 32 && words.length <= 4;
  }

  function extractSectionTextFromMeasure(measure, allowGenericBeat0 = false) {
    if (!measure || typeof measure !== "object") {
      return "";
    }
    const formal = extractMeasureMarker(measure);
    if (formal) {
      return formal;
    }

    const voices = Array.isArray(measure.voices) ? measure.voices : [];

    // Check beat.marker on ANY beat of ANY voice
    for (const voice of voices) {
      if (!voice || !Array.isArray(voice.beats)) {
        continue;
      }
      for (const beat of voice.beats) {
        if (!beat || !beat.marker) continue;
        const mText = extractStringFromField(beat.marker);
        if (mText && mText.length <= 48) {
          return mText;
        }
      }
    }

    // Check beat.text on beatIndex === 0 across all voices
    for (const voice of voices) {
      if (!voice || !Array.isArray(voice.beats) || voice.beats.length === 0) {
        continue;
      }
      const text0 = readBeatTextRaw(voice.beats[0]);
      if (!text0) continue;
      if (isValidSectionTextCandidate(text0, !allowGenericBeat0)) {
        return text0;
      }
    }

    // Check beat.text on beatIndex > 0 for explicit section keywords
    // (or beatIndex === 1 after a rest beat when allowGenericBeat0 is true)
    for (const voice of voices) {
      if (!voice || !Array.isArray(voice.beats) || voice.beats.length < 2) {
        continue;
      }
      const b0IsEmptyRest = Boolean(voice.beats[0]?.rest && !readBeatTextRaw(voice.beats[0]));
      for (let bi = 1; bi < voice.beats.length; bi += 1) {
        const beat = voice.beats[bi];
        const text = readBeatTextRaw(beat);
        if (!text) continue;
        if (isValidSectionTextCandidate(text, true)) {
          return text;
        }
        if (allowGenericBeat0 && bi === 1 && b0IsEmptyRest && isValidSectionTextCandidate(text, false)) {
          return text;
        }
      }
    }

    return "";
  }

  function extractMeasureMarker(measure) {
    if (!measure || typeof measure !== "object") {
      return "";
    }
    for (const key of ["marker", "markers", "section", "rehearsal", "label", "title", "header", "text"]) {
      if (!measure[key]) continue;
      const text = extractStringFromField(measure[key]);
      if (text && text.length <= 64) {
        return text;
      }
    }
    return "";
  }

  function parseAlternateEndings(raw) {
    if (!raw) {
      return [];
    }
    if (Array.isArray(raw)) {
      return raw
        .map((v) => Math.round(Number(v)))
        .filter((v) => Number.isFinite(v) && v > 0);
    }
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) {
      return [];
    }
    let bits = Math.round(num);
    const endings = [];
    let bit = 0;
    while (bits > 0 && bit < 16) {
      if ((bits & (1 << bit)) !== 0) {
        endings.push(bit + 1);
        bits &= ~(1 << bit);
      }
      bit += 1;
    }
    return endings;
  }

  function isPercussionTrack(track) {
    if (!track || typeof track !== "object") {
      return false;
    }
    if (track.isDrums === true || track.isPercussion === true) {
      return true;
    }
    if (Number(track.instrumentId) === 1024) {
      return true;
    }
    const label = `${track.instrument || ""} ${track.name || ""}`;
    return /\b(drum|drums|drumkit|percussion|bateria)\b/i.test(label);
  }

  function isVocalTrack(track) {
    if (!track || typeof track !== "object") {
      return false;
    }
    const instId = Number(track.instrumentId);
    if (instId >= 52 && instId <= 55) {
      return true;
    }
    const label = `${track.instrument || ""} ${track.name || ""}`;
    return /\b(vocal|vocals|voice|sing|singer|choir|voz)\b/i.test(label);
  }

  function resolveTuning(track) {
    if (Array.isArray(track?.tuning) && track.tuning.length > 0) {
      const cleaned = track.tuning
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 0 && n <= 127);
      if (cleaned.length > 0) {
        return cleaned;
      }
    }
    const instId = Number(track?.instrumentId);
    const label = `${track?.instrument || ""} ${track?.name || ""}`;
    if ((instId >= 32 && instId <= 39) || /\bbass\b/i.test(label)) {
      const strCount = Number(track?.strings) === 5 ? 5 : 4;
      return strCount === 5 ? [43, 38, 33, 28, 23] : [43, 38, 33, 28];
    }
    return [64, 59, 55, 50, 45, 40];
  }

  function extractExplicitBeatChord(beat, allowTextFallback = true) {
    if (!beat || typeof beat !== "object") {
      return null;
    }
    if (beat.chord) {
      const raw = typeof beat.chord === "string" ? beat.chord : beat.chord.text;
      const text = normalizeLabel(raw);
      if (text && text.length <= 20) {
        return { text, fromChordField: true };
      }
    }
    if (allowTextFallback && beat.text) {
      const raw = typeof beat.text === "string" ? beat.text : beat.text.text;
      const text = normalizeLabel(raw);
      if (!text || text.length > 16 || /\s/.test(text)) {
        return null;
      }
      // Single letter like "A" is ambiguous unless context confirms chords
      if (text === "A") {
        return { text, fromChordField: false, ambiguous: true };
      }
      if (STRICT_CHORD_RE.test(text) || SIMPLE_MAJOR_CHORD_RE.test(text)) {
        return { text, fromChordField: false, ambiguous: false };
      }
    }
    return null;
  }

  function looksLikeChordSymbol(text) {
    if (!text || typeof text !== "string") {
      return false;
    }
    const clean = normalizeLabel(text);
    if (!clean || clean.length > 20 || /\s/.test(clean)) {
      return false;
    }
    return EXPLICIT_CHORD_TOKEN_RE.test(clean);
  }

  // --- Chord Detection from Notes ------------------------------------------

  function pitchToName(pc) {
    return NOTE_NAMES[((pc % 12) + 12) % 12];
  }

  function detectChordFromMidis(midis) {
    if (!Array.isArray(midis) || midis.length < 2) {
      return null;
    }
    const sorted = midis.filter((m) => Number.isFinite(m)).sort((a, b) => a - b);
    if (sorted.length < 2) {
      return null;
    }
    const bassMidi = sorted[0];
    const bassPc = ((bassMidi % 12) + 12) % 12;
    const pcSet = new Set(sorted.map((m) => ((m % 12) + 12) % 12));
    if (pcSet.size < 2 || pcSet.size > 5) {
      return null;
    }

    // Special case: inverted power chord [0, 5] -> upper note is root (e.g., G2 + C3 = C5)
    if (pcSet.size === 2) {
      const pcs = Array.from(pcSet);
      const diff01 = (pcs[1] - pcs[0] + 12) % 12;
      if (diff01 === 5) {
        return { name: `${pitchToName(pcs[1])}5`, score: 0.92, rootPc: pcs[1] };
      }
      if (diff01 === 7) {
        return { name: `${pitchToName(pcs[0])}5`, score: 0.95, rootPc: pcs[0] };
      }
    }

    let best = null;
    for (let rootPc = 0; rootPc < 12; rootPc += 1) {
      if (!pcSet.has(rootPc)) {
        continue;
      }
      for (const tpl of CHORD_TEMPLATES) {
        if (tpl.requireBassRoot && bassPc !== rootPc) {
          continue;
        }
        // Only match 2-note power chords when size is 2
        if (tpl.suffix === "5" && pcSet.size > 2) {
          continue;
        }
        const tplSet = new Set(tpl.intervals.map((i) => (rootPc + i) % 12));
        let matched = 0;
        for (const pc of tplSet) {
          if (pcSet.has(pc)) {
            matched += 1;
          }
        }
        if (matched < tpl.intervals.length) {
          // Require full template coverage for crisp guitar chord detection
          continue;
        }
        let extra = 0;
        for (const pc of pcSet) {
          if (!tplSet.has(pc)) {
            extra += 1;
          }
        }
        if (extra > 1) {
          continue;
        }

        const coverage = matched / tpl.intervals.length;
        const bassBonus = bassPc === rootPc ? 0.35 : -0.15;
        const extraPenalty = extra * 0.28;
        const score = coverage + bassBonus - extraPenalty - tpl.penalty;

        if (!best || score > best.score) {
          best = {
            name: `${pitchToName(rootPc)}${tpl.suffix}`,
            score,
            rootPc,
            bassPc
          };
        }
      }
    }

    if (!best || best.score < 0.85) {
      return null;
    }
    return best;
  }

  function collapseConsecutive(list) {
    const out = [];
    for (const item of list) {
      if (!item) continue;
      if (out.length === 0 || out[out.length - 1] !== item) {
        out.push(item);
      }
    }
    return out;
  }

  function extractMeasureBeatMidis(measure, tuning, capo, transpose, lastFretByVoiceString) {
    const stacks = [];
    const allMidis = [];
    const firstHalfMidis = [];
    const secondHalfMidis = [];
    let isRest = true;

    const voices = Array.isArray(measure?.voices) ? measure.voices : [];
    voices.forEach((voice, vi) => {
      if (!voice || voice.rest || !Array.isArray(voice.beats)) {
        return;
      }
      if (!lastFretByVoiceString[vi]) {
        lastFretByVoiceString[vi] = new Map();
      }
      const lastByString = lastFretByVoiceString[vi];
      const beats = voice.beats;
      const midPoint = beats.length / 2;

      beats.forEach((beat, bi) => {
        if (!beat || beat.rest || !Array.isArray(beat.notes)) {
          return;
        }
        const beatMidis = [];
        for (const note of beat.notes) {
          if (!note || note.rest || note.dead) {
            continue;
          }
          const sIdx = Math.round(Number(note.string ?? 0));
          if (!Number.isFinite(sIdx) || sIdx < 0 || sIdx >= tuning.length) {
            continue;
          }
          let fret;
          if (note.tie && lastByString.has(sIdx)) {
            fret = lastByString.get(sIdx);
          } else {
            const rawFret = Number(note.fret);
            if (!Number.isFinite(rawFret)) {
              if (lastByString.has(sIdx)) {
                fret = lastByString.get(sIdx);
              } else {
                continue;
              }
            } else {
              fret = Math.max(0, Math.min(36, Math.round(rawFret)));
            }
          }
          lastByString.set(sIdx, fret);
          const midi = tuning[sIdx] + capo + fret + transpose;
          if (midi >= 0 && midi <= 127) {
            beatMidis.push(midi);
            allMidis.push(midi);
            if (bi < midPoint) {
              firstHalfMidis.push(midi);
            } else {
              secondHalfMidis.push(midi);
            }
            isRest = false;
          }
        }
        if (beatMidis.length > 0) {
          stacks.push(beatMidis);
        }
      });
    });

    return { stacks, allMidis, firstHalfMidis, secondHalfMidis, isRest };
  }

  function collectExplicitChordHits(measure, sectionText = "") {
    const voices = Array.isArray(measure?.voices) ? measure.voices : [];
    let maxBeats = 0;
    for (const voice of voices) {
      if (voice && Array.isArray(voice.beats) && voice.beats.length > maxBeats) {
        maxBeats = voice.beats.length;
      }
    }
    const fieldHits = [];
    const textHits = [];
    for (let bi = 0; bi < maxBeats; bi += 1) {
      let chosenField = null;
      let chosenText = null;
      for (const voice of voices) {
        if (!voice || !Array.isArray(voice.beats)) continue;
        const beat = voice.beats[bi];
        if (!beat) continue;
        const hit = extractExplicitBeatChord(beat, true);
        if (!hit) continue;
        if (
          !hit.fromChordField &&
          bi === 0 &&
          sectionText &&
          readBeatTextRaw(beat) === sectionText
        ) {
          continue;
        }
        if (hit.fromChordField) {
          if (!chosenField) chosenField = hit;
        } else if (!chosenText) {
          chosenText = hit;
        }
      }
      if (chosenField) {
        fieldHits.push(chosenField);
      } else if (chosenText) {
        textHits.push(chosenText);
      }
    }
    return { fieldHits, textHits };
  }

  function extractExplicitChordsForTrack(measures) {
    const chordFieldByMeasure = [];
    const textByMeasure = [];
    let hasChordField = false;
    let nonAmbiguousTextCount = 0;

    for (let mi = 0; mi < measures.length; mi += 1) {
      const measure = measures[mi];
      const sectionText = extractSectionTextFromMeasure(measure, false);
      const { fieldHits, textHits } = collectExplicitChordHits(measure, sectionText);
      if (fieldHits.length > 0) {
        hasChordField = true;
      }
      for (const hit of textHits) {
        if (!hit.ambiguous) {
          nonAmbiguousTextCount += 1;
        }
      }
      chordFieldByMeasure.push(collapseConsecutive(fieldHits.map((h) => h.text)));
      textByMeasure.push(collapseConsecutive(textHits.map((h) => h.text)));
    }

    const trustTextChords = hasChordField || nonAmbiguousTextCount >= 2;
    if (!trustTextChords) {
      return null;
    }

    const merged = measures.map((_, mi) => {
      const fieldChords = chordFieldByMeasure[mi] || [];
      if (fieldChords.length > 0) {
        return fieldChords;
      }
      return textByMeasure[mi] || [];
    });

    if (!merged.some((chords) => chords.length > 0)) {
      return null;
    }
    return { chordsByMeasure: merged, source: "explicit" };
  }

  function extractMeasureChords(measure, trackMeta, transpose = 0, stateRef = null) {
    if (!measure || typeof measure !== "object") {
      return { chords: [], source: "none", pitchClasses: new Set(), exactTokens: new Set(), isRest: true };
    }

    // Priority 1: explicit chord field (deduplicated across voices by beat)
    const explicit = collectExplicitChordHits(measure, extractSectionTextFromMeasure(measure, false))
      .fieldHits.map((hit) => hit.text);

    const isDrums = isPercussionTrack(trackMeta);
    const tuning = resolveTuning(trackMeta);
    const capo = isDrums ? 0 : Math.max(0, Math.round(Number(trackMeta?.capo) || 0));
    const effTranspose = isDrums ? 0 : Math.round(Number(transpose) || 0);
    const lastFret = stateRef || [];

    const exactTokens = new Set();
    const pitchClasses = new Set();
    let isRest = true;

    if (isDrums) {
      for (const voice of voices) {
        if (!voice || voice.rest || !Array.isArray(voice.beats)) continue;
        voice.beats.forEach((beat, bi) => {
          if (!beat || beat.rest || !Array.isArray(beat.notes)) return;
          for (const note of beat.notes) {
            if (!note || note.rest) continue;
            isRest = false;
            exactTokens.add(`d:${Math.round(Number(note.fret) || 0)}@${bi}`);
            pitchClasses.add(Math.round(Number(note.fret) || 0) % 12);
          }
        });
      }
      return {
        chords: collapseConsecutive(explicit),
        source: explicit.length > 0 ? "explicit" : "none",
        pitchClasses,
        exactTokens,
        isRest
      };
    }

    const noteData = extractMeasureBeatMidis(measure, tuning, capo, effTranspose, lastFret);
    isRest = noteData.isRest;

    for (const midi of noteData.allMidis) {
      pitchClasses.add(((midi % 12) + 12) % 12);
    }
    noteData.stacks.forEach((stack, si) => {
      const sorted = Array.from(new Set(stack)).sort((a, b) => a - b);
      exactTokens.add(`${si}:${sorted.join(",")}`);
    });

    if (explicit.length > 0) {
      return {
        chords: collapseConsecutive(explicit),
        source: "explicit",
        pitchClasses,
        exactTokens,
        isRest
      };
    }

    // Priority 2a: simultaneous chord stacks (>= 2 distinct pitch classes per beat)
    const stackChords = [];
    for (const stack of noteData.stacks) {
      const distinctPcs = new Set(stack.map((m) => ((m % 12) + 12) % 12));
      if (distinctPcs.size >= 2) {
        const detected = detectChordFromMidis(stack);
        if (detected) {
          stackChords.push(detected.name);
        }
      }
    }
    if (stackChords.length > 0) {
      return {
        chords: collapseConsecutive(stackChords),
        source: "inferred",
        pitchClasses,
        exactTokens,
        isRest
      };
    }

    // Priority 2b: full-measure arpeggio aggregation
    if (noteData.allMidis.length >= 2) {
      const whole = detectChordFromMidis(noteData.allMidis);
      if (whole) {
        return {
          chords: [whole.name],
          source: "inferred",
          pitchClasses,
          exactTokens,
          isRest
        };
      }

      // Priority 2c: half-measure split aggregation
      const h1 = noteData.firstHalfMidis.length >= 2 ? detectChordFromMidis(noteData.firstHalfMidis) : null;
      const h2 = noteData.secondHalfMidis.length >= 2 ? detectChordFromMidis(noteData.secondHalfMidis) : null;
      const halfChords = collapseConsecutive([h1?.name, h2?.name].filter(Boolean));
      if (halfChords.length > 0) {
        return {
          chords: halfChords,
          source: "inferred",
          pitchClasses,
          exactTokens,
          isRest
        };
      }
    }

    return { chords: [], source: "none", pitchClasses, exactTokens, isRest };
  }

  // --- Measure Fingerprinting & Similarity ---------------------------------

  function jaccard(setA, setB) {
    if ((!setA || setA.size === 0) && (!setB || setB.size === 0)) {
      return 1;
    }
    if (!setA || !setB || setA.size === 0 || setB.size === 0) {
      return 0;
    }
    let intersection = 0;
    for (const item of setA) {
      if (setB.has(item)) {
        intersection += 1;
      }
    }
    const union = setA.size + setB.size - intersection;
    return union > 0 ? intersection / union : 0;
  }

  function buildTrackFingerprints(track, transpose = 0) {
    const measures = Array.isArray(track?.measures) ? track.measures : [];
    const explicitPass = extractExplicitChordsForTrack(measures);
    const lastFret = [];
    let inferredCount = 0;
    let explicitCount = 0;

    const fingerprints = measures.map((measure, mi) => {
      const info = extractMeasureChords(measure, track, transpose, lastFret);
      let chords = info.chords;
      let chordSource = info.source;

      if (explicitPass && explicitPass.chordsByMeasure[mi]?.length > 0) {
        chords = explicitPass.chordsByMeasure[mi];
        chordSource = "explicit";
      }

      if (chordSource === "explicit" && chords.length > 0) {
        explicitCount += 1;
      } else if (chordSource === "inferred" && chords.length > 0) {
        inferredCount += 1;
      }

      const harmonicKey = chords.join("|");
      const exactKey = Array.from(info.exactTokens).sort().join(";");
      return {
        chords,
        chordSource,
        harmonicKey,
        exactKey,
        exactTokens: info.exactTokens,
        pitchClasses: info.pitchClasses,
        isRest: info.isRest
      };
    });

    const overallSource =
      explicitCount > 0 ? "explicit" : inferredCount > 0 ? "inferred" : "none";
    return {
      fingerprints,
      chordSource: overallSource,
      explicitCount,
      inferredCount
    };
  }

  function measureSimilarity(fpA, fpB) {
    if (!fpA || !fpB) {
      return 0;
    }
    const hasHarmonicA = Boolean(fpA.harmonicKey);
    const hasHarmonicB = Boolean(fpB.harmonicKey);
    if (hasHarmonicA || hasHarmonicB) {
      if (hasHarmonicA && hasHarmonicB && fpA.harmonicKey === fpB.harmonicKey) {
        const tokenSim =
          fpA.exactTokens.size > 0 || fpB.exactTokens.size > 0
            ? jaccard(fpA.exactTokens, fpB.exactTokens)
            : 1;
        return Math.max(0.88, 0.88 + 0.12 * tokenSim);
      }
      if (hasHarmonicA && hasHarmonicB && fpA.harmonicKey !== fpB.harmonicKey) {
        const tokenSim =
          fpA.exactTokens.size > 0 || fpB.exactTokens.size > 0
            ? jaccard(fpA.exactTokens, fpB.exactTokens)
            : 0;
        const pcSim =
          fpA.pitchClasses.size > 0 || fpB.pitchClasses.size > 0
            ? jaccard(fpA.pitchClasses, fpB.pitchClasses)
            : 0;
        return 0.55 * tokenSim + 0.25 * pcSim;
      }
      return 0.0;
    }
    if (fpA.isRest && fpB.isRest) {
      return 1.0;
    }
    if (fpA.isRest || fpB.isRest) {
      return 0.0;
    }
    if (fpA.exactKey && fpA.exactKey === fpB.exactKey) {
      return 1.0;
    }

    const tokenSim = jaccard(fpA.exactTokens, fpB.exactTokens);
    const pcSim = jaccard(fpA.pitchClasses, fpB.pitchClasses);
    return 0.65 * tokenSim + 0.35 * pcSim;
  }

  // --- Repeat Barline Analysis & Unrolling ---------------------------------

  function findExplicitRepeatBlocks(measures, startIdx, endIdx) {
    const blocks = [];
    let currentStart = startIdx;

    for (let i = startIdx; i < endIdx; i += 1) {
      const m = measures[i] || {};
      if (m.repeatStart) {
        currentStart = i;
      }
      const repeatCount = Number(m.repeat);
      if (Number.isFinite(repeatCount) && repeatCount >= 2) {
        let blockEnd = i;
        // Include trailing alternate ending bars that belong to this repeat block
        while (blockEnd + 1 < endIdx) {
          const next = measures[blockEnd + 1] || {};
          const nextEndings = parseAlternateEndings(next.alternateEnding);
          if (nextEndings.length > 0 && !next.repeatStart) {
            blockEnd += 1;
          } else {
            break;
          }
        }
        // Alternate endings written before the repeat barline (ending 1) are
        // variations of the common unit and must not become part of the chord pattern.
        let unitEnd = i;
        for (let j = currentStart; j <= i; j += 1) {
          if (parseAlternateEndings(measures[j]?.alternateEnding).length > 0) {
            unitEnd = Math.max(currentStart, j - 1);
            break;
          }
        }
        blocks.push({
          start: currentStart,
          repeatBar: i,
          unitEnd,
          end: blockEnd + 1, // exclusive
          count: Math.round(repeatCount)
        });
        currentStart = blockEnd + 1;
        i = blockEnd;
      }
    }

    return blocks;
  }

  function unrollRepeatTimeline(measures) {
    const list = Array.isArray(measures) ? measures : [];
    const timeline = [];
    const firstPlayPos = new Array(list.length).fill(-1);
    const lastPlayEndPos = new Array(list.length).fill(-1);

    let repeatStart = 0;
    const repeatRemaining = new Map();
    const repeatPass = new Map();
    let i = 0;

    while (i < list.length && timeline.length < MAX_UNROLLED_MEASURES) {
      const m = list[i] || {};
      if (m.repeatStart) {
        repeatStart = i;
      }

      const endings = parseAlternateEndings(m.alternateEnding);
      const currentPass = (repeatPass.get(repeatStart) || 0) + 1;
      if (endings.length > 0 && !endings.includes(currentPass)) {
        i += 1;
        continue;
      }

      const playIdx = timeline.length;
      timeline.push(i);
      if (firstPlayPos[i] === -1) {
        firstPlayPos[i] = playIdx;
      }
      lastPlayEndPos[i] = playIdx + 1;

      const rep = Number(m.repeat);
      if (Number.isFinite(rep) && rep >= 2) {
        const key = `${repeatStart}:${i}`;
        const used = repeatRemaining.has(key) ? repeatRemaining.get(key) : 0;
        if (used + 1 < Math.round(rep)) {
          repeatRemaining.set(key, used + 1);
          repeatPass.set(repeatStart, used + 1);
          i = repeatStart;
          continue;
        }
        repeatRemaining.delete(key);
        repeatPass.delete(repeatStart);
        repeatStart = i + 1;
      }

      i += 1;
    }

    return { timeline, firstPlayPos, lastPlayEndPos };
  }

  // --- Pattern Detection inside a Section ----------------------------------

  function buildCandidatePatternLengths(N) {
    const maxP = Math.floor(N / 2);
    if (maxP < 1) return [];
    const preferredOrder = [4, 2, 8, 3, 6, 1, 12, 16];
    const exactDivisors = [];
    const withTail = [];
    const seen = new Set();

    for (const p of preferredOrder) {
      if (p >= 1 && p <= maxP) {
        seen.add(p);
        if (N % p === 0) exactDivisors.push(p);
        else withTail.push(p);
      }
    }
    for (let p = 1; p <= maxP; p += 1) {
      if (seen.has(p)) continue;
      if (N % p === 0) exactDivisors.push(p);
      else withTail.push(p);
    }

    return { exactDivisors, withTail };
  }

  function evaluateWrittenPattern(fps, P, allowTail) {
    const N = fps.length;
    const repeats = Math.floor(N / P);
    if (repeats < 2) return null;
    const tail = N - repeats * P;

    if (!allowTail && tail !== 0) {
      return null;
    }
    if (allowTail && (tail === 0 || tail > Math.min(2, P - 1))) {
      return null;
    }

    let simSum = 0;
    let simCount = 0;
    let minBarSim = 1;

    for (let r = 1; r < repeats; r += 1) {
      for (let k = 0; k < P; k += 1) {
        const sim = measureSimilarity(fps[k], fps[r * P + k]);
        const isLastTurnaround = r === repeats - 1 && k === P - 1 && P >= 2;
        if (!isLastTurnaround && sim < minBarSim) {
          minBarSim = sim;
        }
        // Soften impact of a final turnaround fill bar
        const effectiveSim = isLastTurnaround ? Math.max(sim, 0.6) : sim;
        simSum += effectiveSim;
        simCount += 1;
      }
    }

    const avgSim = simCount > 0 ? simSum / simCount : 0;
    if (avgSim < 0.78 || minBarSim < 0.5) {
      return null;
    }

    // Prefer exact matches with musical phrase lengths and more complete coverage
    const musicalBonus = [4, 2, 8].includes(P) ? 0.03 : P === 1 ? -0.02 : 0;
    const tailPenalty = tail > 0 ? 0.08 * (tail / P) : 0;
    const score = avgSim + musicalBonus - tailPenalty;

    return {
      unitLength: P,
      repeats,
      tailMeasures: tail,
      avgSim,
      score
    };
  }

  function detectLinearRepetition(fps) {
    const N = fps.length;
    if (N < 2) {
      return { unitLength: N, repeats: 1, tailMeasures: 0, source: "none" };
    }

    const { exactDivisors, withTail } = buildCandidatePatternLengths(N);
    let bestExact = null;
    for (const P of exactDivisors) {
      const candidate = evaluateWrittenPattern(fps, P, false);
      if (candidate && (!bestExact || candidate.score > bestExact.score + 0.015)) {
        bestExact = candidate;
      }
    }
    if (bestExact) {
      return {
        unitLength: bestExact.unitLength,
        repeats: bestExact.repeats,
        tailMeasures: 0,
        source: "pattern"
      };
    }

    let bestTail = null;
    for (const P of withTail) {
      const candidate = evaluateWrittenPattern(fps, P, true);
      if (candidate && (!bestTail || candidate.score > bestTail.score + 0.015)) {
        bestTail = candidate;
      }
    }
    if (bestTail) {
      return {
        unitLength: bestTail.unitLength,
        repeats: bestTail.repeats,
        tailMeasures: bestTail.tailMeasures,
        source: "pattern"
      };
    }

    return { unitLength: N, repeats: 1, tailMeasures: 0, source: "none" };
  }

  function detectSectionRepetition(measures, fps, startIdx, endIdx) {
    const N = endIdx - startIdx;
    if (N <= 0) {
      return { unitLength: 0, repeats: 1, tailMeasures: 0, repeatSource: "none" };
    }

    const blocks = findExplicitRepeatBlocks(measures, startIdx, endIdx);
    if (blocks.length === 1) {
      const blk = blocks[0];
      const coversSection = blk.start === startIdx && blk.end === endIdx;
      const tailOnly = blk.start === startIdx && endIdx - blk.end <= 2;
      if (coversSection || tailOnly) {
        const unitEnd = Number.isFinite(blk.unitEnd) ? blk.unitEnd : blk.repeatBar;
        const innerLen = Math.max(1, unitEnd - blk.start + 1);
        const innerFps = fps.slice(blk.start, blk.start + innerLen);
        const sub = detectLinearRepetition(innerFps);
        const tailMeasures = endIdx - blk.end;
        if (sub.repeats >= 2 && sub.tailMeasures === 0) {
          return {
            unitLength: sub.unitLength,
            repeats: blk.count * sub.repeats,
            tailMeasures,
            repeatSource: "barline"
          };
        }
        return {
          unitLength: innerLen,
          repeats: blk.count,
          tailMeasures,
          repeatSource: "barline"
        };
      }
    }

    const sectionFps = fps.slice(startIdx, endIdx);
    const linear = detectLinearRepetition(sectionFps);
    return {
      unitLength: linear.unitLength,
      repeats: linear.repeats,
      tailMeasures: linear.tailMeasures,
      repeatSource: linear.source
    };
  }

  function extractUnitChordsByBar(unitFps) {
    if (!Array.isArray(unitFps) || unitFps.length === 0) {
      return [];
    }
    return unitFps.map((fp) => {
      const barChords = Array.isArray(fp?.chords) ? fp.chords.filter(Boolean) : [];
      return collapseConsecutive(barChords);
    });
  }

  function extractUnitChords(unitFps) {
    const chordsByBar = extractUnitChordsByBar(unitFps);
    const flat = [];
    for (const barChords of chordsByBar) {
      for (const chord of barChords) {
        flat.push(chord);
      }
    }
    return collapseConsecutive(flat);
  }

  // --- Section Sub-Row Decomposition ---------------------------------------

  function buildSubRowObject(start, end, unitLength, repeats, tailMeasures, repeatSource, analysisFps, chordTrackFps) {
    const safeUnitLen = Math.max(1, Math.min(end - start, unitLength || end - start));
    const unitSliceEnd = Math.min(end, start + safeUnitLen);
    const chordSlice =
      chordTrackFps.length >= unitSliceEnd
        ? chordTrackFps.slice(start, unitSliceEnd)
        : analysisFps.slice(start, unitSliceEnd);
    const unitFps = analysisFps.slice(start, unitSliceEnd);
    const chordsByBar = extractUnitChordsByBar(chordSlice);
    return {
      index: 0,
      startMeasure: start,
      endMeasure: end, // exclusive
      measureCount: end - start,
      unitLength: safeUnitLen,
      repeats: Math.max(1, repeats || 1),
      tailMeasures: tailMeasures || 0,
      repeatSource: repeatSource || "none",
      chords: collapseConsecutive(chordsByBar.flat()),
      chordsByBar,
      unitFps,
      patternId: "A",
      startMs: 0,
      endMs: 0
    };
  }

  function evaluateRunAt(fps, start, end, P) {
    const available = end - start;
    const maxRepeats = Math.floor(available / P);
    if (maxRepeats < 2) return null;
    if (P === 1 && maxRepeats < 3) return null;

    let validRepeats = 1;
    let totalSim = 0;
    let totalBars = 0;

    for (let r = 1; r < maxRepeats; r += 1) {
      let repSim = 0;
      let repMin = 1;
      let firstPrefixSum = 0;
      let ok = true;

      for (let k = 0; k < P; k += 1) {
        const sim = measureSimilarity(fps[start + k], fps[start + r * P + k]);
        if (k < P - 1) {
          firstPrefixSum += sim;
        }
        if (sim < repMin) {
          repMin = sim;
        }
        repSim += sim;
      }

      const repAvg = repSim / P;
      const prefixAvg = P >= 2 ? firstPrefixSum / (P - 1) : repAvg;

      if (P === 1) {
        if (repMin < 0.9) {
          ok = false;
        }
      } else {
        const strictMatch = repAvg >= 0.82 && repMin >= 0.72;
        const turnaroundMatch =
          r === maxRepeats - 1 &&
          r >= 1 &&
          prefixAvg >= 0.85 &&
          repAvg >= 0.74;
        if (!strictMatch && !turnaroundMatch) {
          ok = false;
        }
      }

      if (!ok) {
        break;
      }
      validRepeats += 1;
      totalSim += repSim;
      totalBars += P;
    }

    if (validRepeats < 2) return null;
    if (P === 1 && validRepeats < 3) return null;

    const avgSim = totalBars > 0 ? totalSim / totalBars : 0;
    if (P >= 2 && avgSim < 0.82) {
      // Allow single turnaround case when validRepeats >= 2 and prefix was clean
      if (avgSim < 0.74) return null;
    }

    return {
      unitLength: P,
      repeats: validRepeats,
      covered: validRepeats * P,
      avgSim
    };
  }

  function buildRunCandidateLengths(rem) {
    const maxP = Math.floor(rem / 2);
    if (maxP < 1) return [];
    const preferred = [4, 2, 8, 3, 6, 1, 12, 16];
    const out = [];
    const seen = new Set();
    for (const p of preferred) {
      if (p >= 1 && p <= maxP) {
        out.push(p);
        seen.add(p);
      }
    }
    for (let p = 1; p <= maxP; p += 1) {
      if (!seen.has(p)) {
        out.push(p);
      }
    }
    return out;
  }

  function splitGapByKnownUnits(gapRow, knownUnits, analysisFps, chordTrackFps) {
    const results = [];
    let cursor = gapRow.startMeasure;
    const end = gapRow.endMeasure;

    while (cursor < end) {
      let bestUnit = null;
      let bestPos = -1;

      for (const unit of knownUnits) {
        const uLen = unit.unitLength;
        if (uLen < 2 || end - cursor < uLen + 1) continue;
        for (let pos = cursor; pos + uLen <= end; pos += 1) {
          let sum = 0;
          let min = 1;
          for (let k = 0; k < uLen; k += 1) {
            const sim = measureSimilarity(analysisFps[pos + k], unit.unitFps[k]);
            sum += sim;
            if (sim < min) min = sim;
          }
          const avg = sum / uLen;
          if (avg >= 0.85 && min >= 0.72) {
            if (pos < bestPos || bestPos === -1 || (pos === bestPos && uLen > bestUnit.unitLength)) {
              bestPos = pos;
              bestUnit = unit;
            }
            break;
          }
        }
      }

      if (!bestUnit || bestPos === -1) {
        results.push(buildSubRowObject(cursor, end, end - cursor, 1, 0, "none", analysisFps, chordTrackFps));
        break;
      }

      if (bestPos > cursor) {
        results.push(
          buildSubRowObject(cursor, bestPos, bestPos - cursor, 1, 0, "none", analysisFps, chordTrackFps)
        );
      }
      const matchEnd = bestPos + bestUnit.unitLength;
      results.push(
        buildSubRowObject(
          bestPos,
          matchEnd,
          bestUnit.unitLength,
          1,
          0,
          "pattern",
          analysisFps,
          chordTrackFps
        )
      );
      cursor = matchEnd;
    }

    return results;
  }

  function decomposeLinearSlice(s, e, analysisFps, chordTrackFps) {
    const N = e - s;
    if (N <= 1) {
      return [buildSubRowObject(s, e, N, 1, 0, "none", analysisFps, chordTrackFps)];
    }

    // Whole slice is a single exact repeating pattern?
    const wholeFps = analysisFps.slice(s, e);
    const { exactDivisors } = buildCandidatePatternLengths(N);
    let bestExact = null;
    for (const P of exactDivisors) {
      const cand = evaluateWrittenPattern(wholeFps, P, false);
      if (cand && (!bestExact || cand.score > bestExact.score + 0.015)) {
        bestExact = cand;
      }
    }
    if (bestExact && bestExact.repeats >= 2 && bestExact.avgSim >= 0.82) {
      return [
        buildSubRowObject(s, e, bestExact.unitLength, bestExact.repeats, 0, "pattern", analysisFps, chordTrackFps)
      ];
    }

    // Scan left-to-right for consecutive repeating runs
    const musicalRank = new Map([[4, 6], [2, 5], [8, 4], [3, 3], [6, 2], [1, 0]]);
    const rawRuns = [];
    let cursor = s;
    let gapStart = -1;

    const flushGap = (gapEnd) => {
      if (gapStart !== -1 && gapEnd > gapStart) {
        rawRuns.push(
          buildSubRowObject(gapStart, gapEnd, gapEnd - gapStart, 1, 0, "none", analysisFps, chordTrackFps)
        );
        gapStart = -1;
      }
    };

    while (cursor < e) {
      const rem = e - cursor;
      const lengths = buildRunCandidateLengths(rem);
      let bestRun = null;

      for (const P of lengths) {
        const cand = evaluateRunAt(analysisFps, cursor, e, P);
        if (!cand) continue;
        if (!bestRun) {
          bestRun = cand;
          continue;
        }
        if (cand.covered > bestRun.covered) {
          bestRun = cand;
        } else if (cand.covered === bestRun.covered) {
          const rCand = musicalRank.get(cand.unitLength) ?? 1;
          const rBest = musicalRank.get(bestRun.unitLength) ?? 1;
          if (rCand > rBest || (rCand === rBest && cand.avgSim > bestRun.avgSim)) {
            bestRun = cand;
          }
        }
      }

      if (bestRun) {
        flushGap(cursor);
        const runEnd = cursor + bestRun.covered;
        rawRuns.push(
          buildSubRowObject(
            cursor,
            runEnd,
            bestRun.unitLength,
            bestRun.repeats,
            0,
            "pattern",
            analysisFps,
            chordTrackFps
          )
        );
        cursor = runEnd;
      } else {
        if (gapStart === -1) {
          gapStart = cursor;
        }
        cursor += 1;
      }
    }
    flushGap(e);

    // If no run repeated, keep entire slice as a single 1x sub-row
    if (!rawRuns.some((r) => r.repeats >= 2)) {
      return [buildSubRowObject(s, e, N, 1, 0, "none", analysisFps, chordTrackFps)];
    }

    // Post-pass: split 1x gap rows that contain a known repeating unit of length >= 2
    const knownUnits = rawRuns.filter((r) => r.repeats >= 2 && r.unitLength >= 2);
    if (knownUnits.length === 0) {
      return rawRuns;
    }

    const refined = [];
    for (const row of rawRuns) {
      if (row.repeats === 1 && row.measureCount >= 3) {
        const split = splitGapByKnownUnits(row, knownUnits, analysisFps, chordTrackFps);
        refined.push(...split);
      } else {
        refined.push(row);
      }
    }
    return refined;
  }

  function decomposeSectionSubRows(measures, analysisFps, chordTrackFps, startIdx, endIdx) {
    const N = endIdx - startIdx;
    if (N <= 0) {
      return [];
    }

    const blocks = findExplicitRepeatBlocks(measures, startIdx, endIdx);
    const subRows = [];

    if (blocks.length > 0) {
      let cursor = startIdx;
      for (const blk of blocks) {
        if (blk.start > cursor) {
          subRows.push(...decomposeLinearSlice(cursor, blk.start, analysisFps, chordTrackFps));
        }
        const unitEnd = Number.isFinite(blk.unitEnd) ? blk.unitEnd : blk.repeatBar;
        const innerLen = Math.max(1, unitEnd - blk.start + 1);
        const innerFps = analysisFps.slice(blk.start, blk.start + innerLen);
        const sub = detectLinearRepetition(innerFps);
        if (sub.repeats >= 2 && sub.tailMeasures === 0) {
          subRows.push(
            buildSubRowObject(
              blk.start,
              blk.end,
              sub.unitLength,
              blk.count * sub.repeats,
              0,
              "barline",
              analysisFps,
              chordTrackFps
            )
          );
        } else {
          subRows.push(
            buildSubRowObject(
              blk.start,
              blk.end,
              innerLen,
              blk.count,
              0,
              "barline",
              analysisFps,
              chordTrackFps
            )
          );
        }
        cursor = blk.end;
      }
      if (cursor < endIdx) {
        subRows.push(...decomposeLinearSlice(cursor, endIdx, analysisFps, chordTrackFps));
      }
    } else {
      subRows.push(...decomposeLinearSlice(startIdx, endIdx, analysisFps, chordTrackFps));
    }

    // Re-index sub-rows
    subRows.forEach((r, idx) => {
      r.index = idx;
    });
    return subRows;
  }

  // --- Section Segmentation ------------------------------------------------

  function mergeMarkersFromParts(primaryMeasures, fallbackParts, extractor, baseMarkers = null) {
    const markers = baseMarkers
      ? baseMarkers.slice()
      : new Array(primaryMeasures.length).fill("");
    let added = 0;
    const partsMeasures = [primaryMeasures];
    if (Array.isArray(fallbackParts)) {
      for (const part of fallbackParts) {
        const pm = Array.isArray(part?.measures) ? part.measures : [];
        if (pm.length > 0) {
          partsMeasures.push(pm);
        }
      }
    }

    for (const pm of partsMeasures) {
      const len = Math.min(primaryMeasures.length, pm.length);
      for (let i = 0; i < len; i += 1) {
        if (markers[i]) continue;
        const text = extractor(pm[i]);
        if (text) {
          markers[i] = text;
          added += 1;
        }
      }
    }

    return { markers, added };
  }

  function mergeStoreMarkers(markers, storeMarkers, totalMeasures) {
    if (!Array.isArray(storeMarkers) || storeMarkers.length === 0) {
      return 0;
    }
    let added = 0;

    const place = (rawIdx, rawVal) => {
      const idx = Math.round(Number(rawIdx));
      if (!Number.isFinite(idx) || idx < 0 || idx >= totalMeasures) {
        return;
      }
      if (markers[idx]) {
        return;
      }
      const text = extractStringFromField(rawVal);
      if (text && text.length <= 64) {
        markers[idx] = text;
        added += 1;
      }
    };

    for (const entry of storeMarkers) {
      const data = entry?.data;
      if (!data || typeof data !== "object") {
        continue;
      }
      if (Array.isArray(data)) {
        for (const item of data) {
          if (!item || typeof item !== "object") continue;
          const idx =
            item.measure ??
            item.measureIndex ??
            item.bar ??
            item.barIndex ??
            item.index;
          if (idx === undefined || idx === null) continue;
          place(idx, item.text ?? item.title ?? item.name ?? item.label ?? item.value ?? item);
        }
      } else {
        for (const [key, val] of Object.entries(data)) {
          if (!/^\d+$/.test(key)) continue;
          place(Number(key), val);
        }
      }
    }

    return added;
  }

  function hasDenseGenericRun(candidates, totalMeasures) {
    const filledIndices = [];
    for (let i = 0; i < candidates.length; i += 1) {
      if (candidates[i]) filledIndices.push(i);
    }
    if (filledIndices.length === 0) {
      return false;
    }
    if (filledIndices.length > Math.max(24, Math.floor(totalMeasures * 0.3))) {
      return true;
    }
    let streak = 1;
    for (let i = 1; i < filledIndices.length; i += 1) {
      if (filledIndices[i] === filledIndices[i - 1] + 1) {
        streak += 1;
        if (streak >= 4) {
          return true;
        }
      } else {
        streak = 1;
      }
    }
    return false;
  }

  function extractFormalOrBeatMarker(measure) {
    const formal = extractMeasureMarker(measure);
    if (formal) return formal;
    const voices = Array.isArray(measure?.voices) ? measure.voices : [];
    for (const voice of voices) {
      if (!voice || !Array.isArray(voice.beats)) continue;
      for (const beat of voice.beats) {
        if (!beat || !beat.marker) continue;
        const mText = extractStringFromField(beat.marker);
        if (mText && mText.length <= 48) {
          return mText;
        }
      }
    }
    return "";
  }

  function resolveMarkers(primaryMeasures, fallbackParts, storeMarkers = []) {
    const totalMeasures = primaryMeasures.length;
    let markers = new Array(totalMeasures).fill("");
    let total = 0;

    // Pass 1: formal measure markers + beat.marker + store-level markers/sections
    const formal = mergeMarkersFromParts(primaryMeasures, fallbackParts, extractFormalOrBeatMarker);
    markers = formal.markers;
    total += formal.added;
    total += mergeStoreMarkers(markers, storeMarkers, totalMeasures);

    // Pass 2: explicit section keywords written as beat text (PT / EN / ES)
    const keyword = mergeMarkersFromParts(
      primaryMeasures,
      fallbackParts,
      (m) => extractSectionTextFromMeasure(m, false),
      markers
    );
    markers = keyword.markers;
    total += keyword.added;

    // Pass 3: ALWAYS run to catch sparse non-keyword section headers like
    // "Band Entrance", "Full Band", "Quiet Part" even when keyword markers exist.
    // Guard against dense lyric tracks (4+ consecutive bars or > 30% of bars).
    const blank = new Array(totalMeasures).fill("");
    const generic = mergeMarkersFromParts(
      primaryMeasures,
      fallbackParts,
      (m) => {
        const text = extractSectionTextFromMeasure(m, true);
        if (!text) return "";
        if (SECTION_KEYWORD_RE.test(stripAccents(text))) return "";
        return text;
      },
      blank
    );
    if (generic.added > 0 && !hasDenseGenericRun(generic.markers, totalMeasures)) {
      for (let i = 0; i < totalMeasures; i += 1) {
        if (!markers[i] && generic.markers[i]) {
          markers[i] = generic.markers[i];
          total += 1;
        }
      }
    }

    return { markers, hasMarkers: total > 0 };
  }

  function phraseSimilarity(fps, aStart, bStart, len) {
    if (len <= 0) return 0;
    let sum = 0;
    for (let k = 0; k < len; k += 1) {
      sum += measureSimilarity(fps[aStart + k], fps[bStart + k]);
    }
    return sum / len;
  }

  function detectAutoBoundaries(measures, fps) {
    const N = measures.length;
    const cuts = new Set([0]);

    // 1. Structural barlines (repeatStart, after repeat end, doubleBarline)
    for (let i = 0; i < N; i += 1) {
      const m = measures[i] || {};
      if (m.repeatStart && i > 0) {
        cuts.add(i);
      }
      const rep = Number(m.repeat);
      if (Number.isFinite(rep) && rep >= 2 && i + 1 < N) {
        cuts.add(i + 1);
      }
      if (m.doubleBarline && i + 1 < N) {
        cuts.add(i + 1);
      }
    }

    // 2. If barlines didn't segment much, detect harmonic phrase transitions
    const sortedSoFar = Array.from(cuts).sort((a, b) => a - b);
    const segments = [];
    for (let s = 0; s < sortedSoFar.length; s += 1) {
      const start = sortedSoFar[s];
      const end = s + 1 < sortedSoFar.length ? sortedSoFar[s + 1] : N;
      segments.push({ start, end });
    }

    for (const seg of segments) {
      const len = seg.end - seg.start;
      if (len < 8) continue;

      // Only split long uniform segments into distinct harmonic phrases
      const windowSize = len >= 16 ? 4 : 2;
      let prevStart = seg.start;
      let pos = seg.start + windowSize;

      while (pos + windowSize <= seg.end) {
        const sim = phraseSimilarity(fps, prevStart, pos, windowSize);
        if (sim < 0.55) {
          // Verify that next phrase differs from previous phrase AND check if we
          // are mid-way through a 4-bar phrase when windowSize is 2
          cuts.add(pos);
          prevStart = pos;
        }
        pos += windowSize;
      }
    }

    const sorted = Array.from(cuts).sort((a, b) => a - b);

    // Merge tiny 1-bar orphan segments unless bordered by explicit repeat barlines
    const merged = [];
    for (let i = 0; i < sorted.length; i += 1) {
      const start = sorted[i];
      const end = i + 1 < sorted.length ? sorted[i + 1] : N;
      if (
        merged.length > 0 &&
        end - start < 2 &&
        !measures[start]?.repeatStart &&
        !(Number(measures[start]?.repeat) >= 2) &&
        !measures[start - 1]?.doubleBarline
      ) {
        continue;
      }
      merged.push(start);
    }

    return merged.length > 0 ? merged : [0];
  }

  // --- Cross-Section Pattern Grouping --------------------------------------

  function indexToPatternId(index) {
    if (index < 26) {
      return String.fromCharCode(65 + index);
    }
    const first = Math.floor(index / 26) - 1;
    const second = index % 26;
    return `${String.fromCharCode(65 + first)}${String.fromCharCode(65 + second)}`;
  }

  function unitChordsSignature(unit) {
    if (Array.isArray(unit.chordsByBar) && unit.chordsByBar.length > 0) {
      return unit.chordsByBar
        .map((bar) => (Array.isArray(bar) ? bar.join(" ") : ""))
        .join("|");
    }
    return (unit.chords || []).join("|");
  }

  function unitLengthOf(unit) {
    const explicit = Number(unit?.unitLength);
    if (Number.isFinite(explicit) && explicit > 0) {
      return explicit;
    }
    if (Array.isArray(unit?.unitFps) && unit.unitFps.length > 0) {
      return unit.unitFps.length;
    }
    if (Array.isArray(unit?.chordsByBar) && unit.chordsByBar.length > 0) {
      return unit.chordsByBar.length;
    }
    return 0;
  }

  function unitSimilarity(unitA, unitB) {
    const lenA = unitLengthOf(unitA);
    const lenB = unitLengthOf(unitB);
    if (lenA > 0 && lenB > 0 && lenA !== lenB) {
      return 0;
    }

    const chordsA = unitA.chords || [];
    const chordsB = unitB.chords || [];
    const hasChordsA = chordsA.length > 0;
    const hasChordsB = chordsB.length > 0;

    if (hasChordsA || hasChordsB) {
      if (!hasChordsA || !hasChordsB) {
        return 0;
      }
      const keyA = unitChordsSignature(unitA);
      const keyB = unitChordsSignature(unitB);
      if (keyA === keyB) {
        return 1.0;
      }
      // Different non-empty chord progressions are distinct patterns
      return 0.0;
    }

    const fpsA = unitA.unitFps || [];
    const fpsB = unitB.unitFps || [];
    if (fpsA.length === 0 || fpsB.length === 0) {
      return 0;
    }
    if (fpsA.length !== fpsB.length) {
      return 0;
    }
    let sum = 0;
    for (let k = 0; k < fpsA.length; k += 1) {
      sum += measureSimilarity(fpsA[k], fpsB[k]);
    }
    return sum / fpsA.length;
  }

  function assignPatternGroups(sections) {
    const patterns = [];

    const assignUnit = (item) => {
      let matched = null;
      for (const pat of patterns) {
        if (unitSimilarity(item, pat) >= 0.8) {
          matched = pat;
          break;
        }
      }
      if (matched) {
        item.patternId = matched.patternId;
        item.colorIndex = matched.colorIndex;
      } else {
        const idx = patterns.length;
        const patternId = indexToPatternId(idx);
        const colorIndex = idx % PATTERN_COLOR_COUNT;
        patterns.push({
          patternId,
          colorIndex,
          unitLength: unitLengthOf(item),
          chords: item.chords,
          chordsByBar: item.chordsByBar,
          unitFps: item.unitFps
        });
        item.patternId = patternId;
        item.colorIndex = colorIndex;
      }
    };

    for (const sec of sections) {
      if (Array.isArray(sec.subRows) && sec.subRows.length > 0) {
        for (const sub of sec.subRows) {
          assignUnit(sub);
        }
        sec.patternId = sec.subRows[0].patternId;
        sec.colorIndex = sec.subRows[0].colorIndex;
      } else {
        assignUnit(sec);
      }
    }

    return patterns.length;
  }

  // --- Timestamp Mapping ---------------------------------------------------

  function computeMeasureDurations(measures, automations) {
    const tempos = Array.isArray(automations?.tempo) ? automations.tempo : [];
    const tempoByMeasure = new Map();
    for (const t of tempos) {
      if (!t || typeof t !== "object") continue;
      const mIdx = Math.round(Number(t.measure ?? 0));
      const bpm = Number(t.bpm);
      const type = Number(t.type || 4);
      if (Number.isFinite(mIdx) && Number.isFinite(bpm) && bpm > 0) {
        const qBpm = type > 0 && type !== 4 ? bpm * (4 / type) : bpm;
        tempoByMeasure.set(mIdx, qBpm);
      }
    }

    let currentBpm = tempoByMeasure.get(0) || 120;
    let currentSig = [4, 4];
    const measureDurations = [];

    for (let i = 0; i < measures.length; i += 1) {
      if (tempoByMeasure.has(i)) {
        currentBpm = tempoByMeasure.get(i);
      }
      const sig = measures[i]?.signature;
      if (Array.isArray(sig) && sig.length === 2 && Number(sig[0]) > 0 && Number(sig[1]) > 0) {
        currentSig = [Number(sig[0]), Number(sig[1])];
      }
      const quarterBeats = currentSig[0] * (4 / currentSig[1]);
      const ms = (quarterBeats / currentBpm) * 60000;
      measureDurations.push(ms);
    }
    return measureDurations;
  }

  function estimateDurationsByTempo(measures, automations) {
    const measureDurations = computeMeasureDurations(measures, automations);
    const cumulativeStart = [0];
    for (let i = 0; i < measureDurations.length; i += 1) {
      cumulativeStart.push(cumulativeStart[i] + measureDurations[i]);
    }
    return cumulativeStart;
  }

  function parseTimestampArray(rawTimestamps) {
    if (!Array.isArray(rawTimestamps)) {
      return [];
    }
    const out = [];
    for (const item of rawTimestamps) {
      if (typeof item === "number" && Number.isFinite(item)) {
        out.push(item);
      } else if (item && typeof item === "object") {
        for (const key of ["timestamp", "time", "ms", "start"]) {
          const value = Number(item[key]);
          if (Number.isFinite(value)) {
            out.push(value);
            break;
          }
        }
      }
    }
    return out;
  }

  function measureBeatCount(measure) {
    const voices = Array.isArray(measure?.voices) ? measure.voices : [];
    let maxBeats = 0;
    for (const voice of voices) {
      if (!voice || !Array.isArray(voice.beats)) continue;
      if (voice.beats.length > maxBeats) {
        maxBeats = voice.beats.length;
      }
    }
    return Math.max(1, maxBeats);
  }

  function buildPrefix(values) {
    const prefix = [0];
    for (let i = 0; i < values.length; i += 1) {
      prefix.push(prefix[i] + values[i]);
    }
    return prefix;
  }

  function mapRangesToTimestamps(ranges, measures, rawTimestamps, automations) {
    const list = Array.isArray(measures) ? measures : [];
    const n = list.length;
    const { timeline, firstPlayPos, lastPlayEndPos } = unrollRepeatTimeline(list);
    const playedN = timeline.length;
    const ts = parseTimestampArray(rawTimestamps);
    const beatCounts = list.map(measureBeatCount);
    const playedBeatCounts = timeline.map((mi) => beatCounts[mi] || 1);
    const totalWrittenBeats = beatCounts.reduce((a, b) => a + b, 0);
    const totalPlayedBeats = playedBeatCounts.reduce((a, b) => a + b, 0);
    const measureDurations = computeMeasureDurations(list, automations);
    const playedDurations = timeline.map((mi) => measureDurations[mi] || 2000);
    const playedDurationPrefix = buildPrefix(playedDurations);
    const writtenDurationPrefix = buildPrefix(measureDurations);
    const playedBeatPrefix = buildPrefix(playedBeatCounts);
    const writtenBeatPrefix = buildPrefix(beatCounts);

    const matchCount = (length, expected) =>
      expected > 0 && (length === expected || length === expected + 1);

    let mode = "";
    if (ts.length > 0 && n > 0) {
      if (playedN > 0 && matchCount(ts.length, playedN)) {
        mode = "played-measure";
      } else if (matchCount(ts.length, n)) {
        mode = "written-measure";
      } else if (matchCount(ts.length, totalPlayedBeats)) {
        mode = "played-beat";
      } else if (matchCount(ts.length, totalWrittenBeats)) {
        mode = "written-beat";
      } else if (playedN > 0 && Math.abs(ts.length - playedN) <= 2) {
        mode = "played-measure";
      } else if (Math.abs(ts.length - n) <= 2) {
        mode = "written-measure";
      } else if (totalPlayedBeats > 0 && Math.abs(ts.length - totalPlayedBeats) <= Math.max(4, totalPlayedBeats * 0.02)) {
        mode = "played-beat";
      } else if (totalWrittenBeats > 0 && Math.abs(ts.length - totalWrittenBeats) <= Math.max(4, totalWrittenBeats * 0.02)) {
        mode = "written-beat";
      }
    }

    const clampMeasure = (value) => Math.max(0, Math.min(n, Math.round(Number(value) || 0)));

    const playedSpanForRange = (sec) => {
      const startMeasure = clampMeasure(sec.startMeasure);
      const endMeasure = Math.max(startMeasure + 1, clampMeasure(sec.endMeasure));
      let startPos = firstPlayPos[startMeasure];
      if (!(startPos >= 0)) {
        startPos = timeline.findIndex(
          (mi) => mi >= startMeasure && mi < endMeasure
        );
      }
      if (!(startPos >= 0)) {
        startPos = Math.min(playedN, startMeasure);
      }
      let endPos = lastPlayEndPos[endMeasure - 1];
      if (!(endPos > startPos)) {
        for (let p = timeline.length - 1; p >= 0; p -= 1) {
          if (timeline[p] >= startMeasure && timeline[p] < endMeasure) {
            endPos = p + 1;
            break;
          }
        }
      }
      if (!(endPos > startPos)) {
        endPos = Math.min(playedN, Math.max(startPos + 1, endMeasure));
      }
      return { startPos, endPos, startMeasure, endMeasure };
    };

    if (mode === "played-measure" || mode === "written-measure" || mode === "played-beat" || mode === "written-beat") {
      const playedMode = mode.startsWith("played");
      const beatMode = mode.endsWith("beat");
      const totalUnits = beatMode
        ? playedMode
          ? totalPlayedBeats
          : totalWrittenBeats
        : playedMode
          ? playedN
          : n;
      const avgStep =
        ts.length > 1 && totalUnits > 1
          ? (ts[ts.length - 1] - ts[0]) / Math.min(totalUnits - 1, ts.length - 1)
          : 500;
      const endTimestampFor = (endUnit) => {
        if (endUnit < ts.length) {
          return ts[endUnit];
        }
        const lastTs = ts[ts.length - 1] ?? 0;
        return lastTs + Math.max(1, endUnit - (ts.length - 1)) * Math.max(1, avgStep);
      };
      const startTimestampFor = (startUnit) => {
        if (ts.length === 0) return 0;
        const idx = Math.max(0, Math.min(ts.length - 1, startUnit));
        return ts[idx] ?? 0;
      };

      for (const sec of ranges) {
        let startUnit;
        let endUnit;
        if (playedMode) {
          const span = playedSpanForRange(sec);
          if (beatMode) {
            startUnit = playedBeatPrefix[span.startPos] ?? 0;
            endUnit = playedBeatPrefix[span.endPos] ?? totalPlayedBeats;
          } else {
            startUnit = span.startPos;
            endUnit = span.endPos;
          }
        } else {
          const startMeasure = clampMeasure(sec.startMeasure);
          const endMeasure = Math.max(startMeasure + 1, clampMeasure(sec.endMeasure));
          if (beatMode) {
            startUnit = writtenBeatPrefix[startMeasure] ?? 0;
            endUnit = writtenBeatPrefix[endMeasure] ?? totalWrittenBeats;
          } else {
            startUnit = startMeasure;
            endUnit = endMeasure;
          }
        }
        const startMs = startTimestampFor(startUnit);
        const endMs = Math.max(startMs + 250, endTimestampFor(endUnit));
        sec.startMs = Math.round(startMs);
        sec.endMs = Math.round(endMs);
      }
      return;
    }

    // Fallback: estimate timestamps from tempo automation using the played timeline
    // so repeated sections still seek/loop to the right musical moment.
    for (const sec of ranges) {
      const span = playedSpanForRange(sec);
      const startMs = playedDurationPrefix[span.startPos] ?? writtenDurationPrefix[clampMeasure(sec.startMeasure)] ?? 0;
      const endMs =
        playedDurationPrefix[span.endPos] ??
        writtenDurationPrefix[clampMeasure(sec.endMeasure)] ??
        startMs + 2000;
      sec.startMs = Math.round(startMs);
      sec.endMs = Math.round(Math.max(startMs + 250, endMs));
    }
  }

  function mapSectionTimestamps(sections, measures, rawTimestamps, automations) {
    const allRanges = [];
    for (const sec of sections) {
      allRanges.push(sec);
      if (Array.isArray(sec.subRows)) {
        for (const sub of sec.subRows) {
          allRanges.push(sub);
        }
      }
    }
    mapRangesToTimestamps(allRanges, measures, rawTimestamps, automations);
  }

  // --- Harmonic Track Selection --------------------------------------------

  function scoreHarmonicTrack(track) {
    if (!track || typeof track !== "object") return -1;
    if (isPercussionTrack(track) || isVocalTrack(track)) return -1;

    const label = `${track.name || ""} ${track.instrument || ""}`.toLowerCase();
    const instId = Number(track.instrumentId);

    if (/\b(rhythm|base|acompanh|acoustic|viol[aã]o|chord)\b/.test(label)) {
      return 100;
    }
    if (instId === 24 || instId === 25) return 95; // acoustic guitars
    if (instId === 26 || instId === 27 || instId === 28) return 90; // clean/jazz guitars
    if (instId >= 0 && instId <= 7) return 85; // piano / keyboard
    if (instId === 29 || instId === 30) return 80; // overdrive / distortion guitar
    if (/\b(guitar|guitarra|piano|keyboard|teclado|keys|organ|synth)\b/.test(label)) {
      return 75;
    }
    if ((instId >= 32 && instId <= 39) || /\b(bass|baixo)\b/.test(label)) {
      return 40;
    }
    return 50;
  }

  function findBestHarmonicTrackMeta(tracksMeta, currentPartId) {
    if (!Array.isArray(tracksMeta) || tracksMeta.length === 0) {
      return null;
    }
    let best = null;
    let bestScore = -1;
    tracksMeta.forEach((track, idx) => {
      const pid = track?.partId ?? idx;
      if (currentPartId !== null && currentPartId !== undefined && Number(pid) === Number(currentPartId)) {
        return;
      }
      const score = scoreHarmonicTrack(track);
      if (score > bestScore) {
        bestScore = score;
        best = { ...track, partId: pid };
      }
    });
    return bestScore >= 40 ? best : null;
  }

  // --- Main Analysis Entry Point -------------------------------------------

  function analyzeSongStructure(context, options = {}) {
    const partCurrent = context?.partCurrent || null;
    const primaryMeasures = Array.isArray(partCurrent?.measures) ? partCurrent.measures : [];
    const totalMeasures = primaryMeasures.length;

    if (totalMeasures === 0) {
      return {
        title: context?.title || "",
        artist: context?.artist || "",
        totalMeasures: 0,
        uniquePatterns: 0,
        hasMarkers: false,
        chordSource: "none",
        chordTrackName: "",
        sections: []
      };
    }

    const transpose = Math.round(Number(context?.transpose ?? context?.playerState?.transpose) || 0);
    const currentPartId = context?.currentPartId ?? partCurrent?.partId ?? null;
    const tracksMeta = Array.isArray(context?.tracksMeta) ? context.tracksMeta : [];
    const currentMeta =
      tracksMeta.find((t, idx) => Number(t?.partId ?? idx) === Number(currentPartId)) || {};

    const primaryTrack = {
      ...currentMeta,
      ...partCurrent,
      partId: currentPartId
    };

    const inMemoryParts =
      context?.inMemoryParts instanceof Map
        ? Array.from(context.inMemoryParts.values())
        : Array.isArray(context?.inMemoryPartsEntries)
          ? context.inMemoryPartsEntries.map(([, val]) => val).filter(Boolean)
          : [];

    const extraHarmonicParts = Array.isArray(options.extraHarmonicParts)
      ? options.extraHarmonicParts.filter(Boolean)
      : [];

    const allFallbackParts = [...extraHarmonicParts, ...inMemoryParts].filter((p) => {
      if (!p || !Array.isArray(p.measures) || p.measures.length === 0) {
        return false;
      }
      if (p === partCurrent || p.measures === primaryMeasures) {
        return false;
      }
      if (
        p.partId !== undefined &&
        p.partId !== null &&
        currentPartId !== null &&
        currentPartId !== undefined &&
        Number(p.partId) === Number(currentPartId)
      ) {
        return false;
      }
      return true;
    });

    // 1. Build fingerprints for primary track
    const primaryAnalysis = buildTrackFingerprints(primaryTrack, transpose);
    let chordTrackFps = primaryAnalysis.fingerprints;
    let chordSource = primaryAnalysis.chordSource;
    let chordTrackName = "";

    // 2. If primary track has no chords (e.g. drums or single-note lead), borrow from best harmonic in-memory/extra track
    if (chordSource === "none" && allFallbackParts.length > 0) {
      let bestPart = null;
      let bestAnalysis = null;
      let bestScore = -1;

      for (const candidatePart of allFallbackParts) {
        const cPid = candidatePart.partId;
        const cMeta =
          tracksMeta.find((t, idx) => Number(t?.partId ?? idx) === Number(cPid)) || {};
        const merged = { ...cMeta, ...candidatePart };
        const tScore = scoreHarmonicTrack(merged);
        if (tScore < 40) continue;

        const cAnalysis = buildTrackFingerprints(merged, transpose);
        if (cAnalysis.chordSource === "none") continue;

        const bonus = cAnalysis.chordSource === "explicit" ? 50 : 0;
        const coverage = cAnalysis.explicitCount + cAnalysis.inferredCount;
        const totalScore = tScore + bonus + Math.min(20, coverage);
        if (totalScore > bestScore) {
          bestScore = totalScore;
          bestPart = merged;
          bestAnalysis = cAnalysis;
        }
      }

      if (bestPart && bestAnalysis) {
        chordTrackFps = bestAnalysis.fingerprints;
        chordSource = bestAnalysis.chordSource;
        chordTrackName = bestPart.name || bestPart.instrument || "";
      }
    }

    // Use chord-bearing fingerprints for similarity when primary is drums/silent
    const analysisFps = primaryAnalysis.chordSource !== "none"
      ? primaryAnalysis.fingerprints
      : chordTrackFps.length === totalMeasures
        ? chordTrackFps
        : primaryAnalysis.fingerprints;

    // 3. Resolve section markers
    const { markers, hasMarkers } = resolveMarkers(
      primaryMeasures,
      allFallbackParts,
      context?.storeMarkers
    );

    // 4. Segment into chronological sections
    const boundaries = [];
    if (hasMarkers) {
      const firstMarkerIdx = markers.findIndex((m) => Boolean(m));
      const firstIsIntroOnBar1 =
        firstMarkerIdx === 1 && /\bintro\b/i.test(stripAccents(markers[firstMarkerIdx]));
      if (firstMarkerIdx > 0 && !firstIsIntroOnBar1) {
        boundaries.push({ start: 0, label: "Intro" });
      }
      let lastLabelKey = firstMarkerIdx > 0 && !firstIsIntroOnBar1 ? "intro" : "";
      let lastBoundaryIdx = firstMarkerIdx > 0 && !firstIsIntroOnBar1 ? 0 : -10;
      for (let i = 0; i < totalMeasures; i += 1) {
        if (!markers[i]) continue;
        const labelKey = markers[i].toLowerCase();
        // Only suppress duplicate identical labels sitting right next to each other
        // (<= 1 measure apart); two Chorus sections 8+ bars apart must both show up.
        if (labelKey === lastLabelKey && i - lastBoundaryIdx <= 1) {
          continue;
        }
        boundaries.push({ start: i, label: markers[i] });
        lastLabelKey = labelKey;
        lastBoundaryIdx = i;
      }
    } else {
      const autoCuts = detectAutoBoundaries(primaryMeasures, analysisFps);
      autoCuts.forEach((start) => {
        boundaries.push({ start, label: "" });
      });
    }

    const rawSections = boundaries.map((b, idx) => {
      const end = idx + 1 < boundaries.length ? boundaries[idx + 1].start : totalMeasures;
      const subRows = decomposeSectionSubRows(primaryMeasures, analysisFps, chordTrackFps, b.start, end);
      if (subRows.length === 0) {
        subRows.push(
          buildSubRowObject(b.start, end, end - b.start, 1, 0, "none", analysisFps, chordTrackFps)
        );
      }
      const hasSubRows = subRows.length > 0;
      const primarySub = subRows[0];
      const isSingleSub = subRows.length === 1;

      return {
        index: idx,
        label: b.label,
        startMeasure: b.start,
        endMeasure: end, // exclusive
        measureCount: end - b.start,
        unitLength: isSingleSub ? primarySub.unitLength : end - b.start,
        repeats: isSingleSub ? primarySub.repeats : 1,
        tailMeasures: isSingleSub ? primarySub.tailMeasures : 0,
        repeatSource: isSingleSub ? primarySub.repeatSource : "subrows",
        chords: isSingleSub ? primarySub.chords : [],
        chordsByBar: isSingleSub ? primarySub.chordsByBar : [],
        hasSubRows,
        subRows,
        unitFps: primarySub.unitFps,
        patternId: "A",
        colorIndex: 0,
        startMs: 0,
        endMs: 0
      };
    });

    // 5. Assign pattern groups across all sections and sub-rows uniformly
    const uniquePatterns = assignPatternGroups(rawSections);

    // Fill fallback labels when tab has no markers
    if (!hasMarkers) {
      for (const sec of rawSections) {
        if (!sec.label) {
          sec.label = `Parte ${sec.patternId}`;
        }
      }
    }

    // 6. Map section & sub-row timestamps
    const tempoAutomations =
      Array.isArray(partCurrent?.automations?.tempo) && partCurrent.automations.tempo.length > 0
        ? partCurrent.automations
        : primaryTrack?.automations || partCurrent?.automations;
    mapSectionTimestamps(
      rawSections,
      primaryMeasures,
      partCurrent?.timestamps ?? primaryTrack?.timestamps,
      tempoAutomations
    );

    // Strip internal unitFps before returning
    const sections = rawSections.map(({ unitFps, subRows, ...rest }) => ({
      ...rest,
      subRows: (subRows || []).map(({ unitFps: _subFps, ...subRest }) => subRest)
    }));

    return {
      title: context?.title || "",
      artist: context?.artist || "",
      totalMeasures,
      uniquePatterns,
      hasMarkers,
      chordSource,
      chordTrackName,
      sections
    };
  }

  const SongStructure = {
    extractMeasureMarker,
    extractSectionTextFromMeasure,
    isValidSectionTextCandidate,
    parseAlternateEndings,
    extractExplicitBeatChord,
    looksLikeChordSymbol,
    detectChordFromMidis,
    extractMeasureChords,
    buildTrackFingerprints,
    measureSimilarity,
    unrollRepeatTimeline,
    decomposeSectionSubRows,
    pickUnitChords: extractUnitChords,
    unitSimilarity,
    mapRangesToTimestamps,
    findBestHarmonicTrackMeta,
    analyzeSongStructure
  };

  ns.SongStructure = SongStructure;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = SongStructure;
  }
})();
