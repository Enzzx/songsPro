(() => {
  const ns =
    typeof window !== "undefined"
      ? (window.SongsterrHelper = window.SongsterrHelper || {})
      : {};

  // --- CRC-32 & ZIP builder ------------------------------------------------

  const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let c = i;
      for (let k = 0; k < 8; k += 1) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) {
      crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  const textEncoder = new TextEncoder();

  function utf8Bytes(str) {
    return textEncoder.encode(String(str ?? ""));
  }

  async function compressDeflateRaw(bytes) {
    if (typeof CompressionStream !== "function" || bytes.length === 0) {
      return null;
    }
    try {
      const stream = new CompressionStream("deflate-raw");
      const writer = stream.writable.getWriter();
      const writePromise = writer.write(bytes).then(() => writer.close());
      const reader = stream.readable.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (value && value.length > 0) {
          chunks.push(value);
          total += value.length;
        }
      }
      await writePromise;
      const out = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
      }
      return out;
    } catch {
      return null;
    }
  }

  function concatUint8Arrays(chunks) {
    let total = 0;
    for (const chunk of chunks) {
      total += chunk.length;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out;
  }

  function createByteWriter(initialCapacity = 256) {
    let buf = new Uint8Array(initialCapacity);
    let view = new DataView(buf.buffer);
    let len = 0;

    function ensure(extra) {
      if (len + extra <= buf.length) {
        return;
      }
      let nextCap = buf.length * 2;
      while (nextCap < len + extra) {
        nextCap *= 2;
      }
      const next = new Uint8Array(nextCap);
      next.set(buf.subarray(0, len));
      buf = next;
      view = new DataView(buf.buffer);
    }

    return {
      writeByte(v) {
        ensure(1);
        buf[len] = v & 0xff;
        len += 1;
      },
      writeBytes(bytes) {
        if (!bytes || bytes.length === 0) {
          return;
        }
        ensure(bytes.length);
        buf.set(bytes, len);
        len += bytes.length;
      },
      writeUInt16LE(v) {
        ensure(2);
        view.setUint16(len, v >>> 0, true);
        len += 2;
      },
      writeUInt32LE(v) {
        ensure(4);
        view.setUint32(len, v >>> 0, true);
        len += 4;
      },
      writeInt32BE(v) {
        ensure(4);
        view.setInt32(len, v | 0, false);
        len += 4;
      },
      toUint8Array() {
        return buf.slice(0, len);
      }
    };
  }

  async function buildZip(entries, options = {}) {
    const forceStore = Boolean(options?.forceStore);
    const localChunks = [];
    const centralRecords = [];
    let offset = 0;

    for (const entry of entries) {
      const name = String(entry.name || "");
      const nameBytes = utf8Bytes(name);
      const isDir = name.endsWith("/");
      const rawData = isDir
        ? new Uint8Array(0)
        : entry.data instanceof Uint8Array
          ? entry.data
          : utf8Bytes(entry.data || "");
      const crc = crc32(rawData);

      let method = 0;
      let payload = rawData;
      if (!isDir && !forceStore && rawData.length > 0) {
        const compressed = await compressDeflateRaw(rawData);
        if (compressed) {
          method = 8;
          payload = compressed;
        }
      }

      const localHeader = createByteWriter(30 + nameBytes.length);
      localHeader.writeUInt32LE(0x04034b50); // Local file header signature
      localHeader.writeUInt16LE(20); // Version needed to extract (2.0)
      localHeader.writeUInt16LE(0x0800); // UTF-8 filename flag
      localHeader.writeUInt16LE(method); // Compression method (0=STORE, 8=DEFLATE)
      localHeader.writeUInt16LE(0); // Mod time
      localHeader.writeUInt16LE(0); // Mod date
      localHeader.writeUInt32LE(crc);
      localHeader.writeUInt32LE(payload.length);
      localHeader.writeUInt32LE(rawData.length);
      localHeader.writeUInt16LE(nameBytes.length);
      localHeader.writeUInt16LE(0); // Extra length
      localHeader.writeBytes(nameBytes);

      const headerBytes = localHeader.toUint8Array();
      localChunks.push(headerBytes);
      if (payload.length > 0) {
        localChunks.push(payload);
      }

      centralRecords.push({
        nameBytes,
        method,
        crc,
        compressedSize: payload.length,
        uncompressedSize: rawData.length,
        localHeaderOffset: offset,
        isDir
      });

      offset += headerBytes.length + payload.length;
    }

    const centralOffset = offset;
    const centralChunks = [];
    for (const rec of centralRecords) {
      const cd = createByteWriter(46 + rec.nameBytes.length);
      cd.writeUInt32LE(0x02014b50); // Central directory file header signature
      cd.writeUInt16LE(20); // Version made by
      cd.writeUInt16LE(20); // Version needed
      cd.writeUInt16LE(0x0800); // UTF-8 flag
      cd.writeUInt16LE(rec.method);
      cd.writeUInt16LE(0); // Mod time
      cd.writeUInt16LE(0); // Mod date
      cd.writeUInt32LE(rec.crc);
      cd.writeUInt32LE(rec.compressedSize);
      cd.writeUInt32LE(rec.uncompressedSize);
      cd.writeUInt16LE(rec.nameBytes.length);
      cd.writeUInt16LE(0); // Extra field length
      cd.writeUInt16LE(0); // Comment length
      cd.writeUInt16LE(0); // Disk number start
      cd.writeUInt16LE(0); // Internal attrs
      cd.writeUInt32LE(rec.isDir ? 0x10 : 0); // External attrs
      cd.writeUInt32LE(rec.localHeaderOffset);
      cd.writeBytes(rec.nameBytes);
      const cdBytes = cd.toUint8Array();
      centralChunks.push(cdBytes);
      offset += cdBytes.length;
    }

    const centralSize = offset - centralOffset;
    const eocd = createByteWriter(22);
    eocd.writeUInt32LE(0x06054b50); // End of central directory signature
    eocd.writeUInt16LE(0); // Disk number
    eocd.writeUInt16LE(0); // Start disk
    eocd.writeUInt16LE(centralRecords.length);
    eocd.writeUInt16LE(centralRecords.length);
    eocd.writeUInt32LE(centralSize);
    eocd.writeUInt32LE(centralOffset);
    eocd.writeUInt16LE(0); // Comment length

    return concatUint8Arrays([...localChunks, ...centralChunks, eocd.toUint8Array()]);
  }

  // --- GP7/8 Auxiliary Binary Files ----------------------------------------

  function buildBinaryStylesheet() {
    const w = createByteWriter(4);
    w.writeInt32BE(0);
    return w.toUint8Array();
  }

  function buildPartConfiguration(trackInfos) {
    const w = createByteWriter(64);
    const totalViews = 1 + trackInfos.length;
    w.writeInt32BE(totalViews);

    const flagsForTrack = (trackInfo) => (trackInfo.isPercussion ? 0x01 : 0x03);

    // ScoreView 0: multi-track view
    w.writeByte(0); // isMultiRest
    w.writeInt32BE(trackInfos.length);
    for (const trackInfo of trackInfos) {
      w.writeByte(flagsForTrack(trackInfo));
    }

    // ScoreViews 1..N: single-track views
    for (const trackInfo of trackInfos) {
      w.writeByte(0); // isMultiRest
      w.writeInt32BE(1);
      w.writeByte(flagsForTrack(trackInfo));
    }

    // Active view index: first single-track layout (or 0 if no tracks)
    w.writeInt32BE(trackInfos.length > 0 ? 1 : 0);
    return w.toUint8Array();
  }

  function buildLayoutConfiguration(trackInfos) {
    const w = createByteWriter(16 + trackInfos.length * 2);
    w.writeInt32BE(4); // 100% zoom
    w.writeByte(0x00); // Page - Vertical
    w.writeByte(0x00); // MultiVoiceCursor off

    // Multi-track visibility
    for (let i = 0; i < trackInfos.length; i += 1) {
      w.writeByte(0xff);
    }
    // Single-track visibility
    for (let i = 0; i < trackInfos.length; i += 1) {
      w.writeByte(0xff);
    }
    return w.toUint8Array();
  }

  // --- XML & Musical Helpers -----------------------------------------------

  function escapeXml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function cdata(value) {
    return `<![CDATA[${String(value ?? "").replace(/\]\]>/g, "]]]]><![CDATA[>")}]]>`;
  }

  function clampInt(value, min, max, fallback) {
    const num = Math.round(Number(value));
    if (!Number.isFinite(num)) {
      return fallback;
    }
    return Math.max(min, Math.min(max, num));
  }

  function gcd(a, b) {
    let x = Math.abs(Math.round(a));
    let y = Math.abs(Math.round(b));
    while (y !== 0) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x || 1;
  }

  // MIDI pitch spelling (Sharps by default, matching Guitar Pro)
  const STEP_NAMES = ["C", "C", "D", "D", "E", "F", "F", "G", "G", "A", "A", "B"];
  const STEP_ACCIDENTALS = ["", "#", "", "#", "", "", "#", "", "#", "", "#", ""];

  function midiToPitchParts(midiValue) {
    const clamped = clampInt(midiValue, 0, 127, 60);
    const pc = ((clamped % 12) + 12) % 12;
    const octave = Math.floor(clamped / 12);
    return {
      step: STEP_NAMES[pc],
      accidental: STEP_ACCIDENTALS[pc],
      octave: String(octave)
    };
  }

  function renderPitchProperty(propertyName, midiValue, isPercussion) {
    const p = isPercussion
      ? { step: "C", accidental: "", octave: "-1" }
      : midiToPitchParts(midiValue);
    return (
      `<Property name="${propertyName}"><Pitch>` +
      `<Step>${p.step}</Step>` +
      `<Accidental>${p.accidental}</Accidental>` +
      `<Octave>${p.octave}</Octave>` +
      `</Pitch></Property>`
    );
  }

  const GM_NAMES = [
    "Acoustic Grand Piano", "Bright Acoustic Piano", "Electric Grand Piano", "Honky-tonk Piano",
    "Electric Piano 1", "Electric Piano 2", "Harpsichord", "Clavi",
    "Celesta", "Glockenspiel", "Music Box", "Vibraphone",
    "Marimba", "Xylophone", "Tubular Bells", "Dulcimer",
    "Drawbar Organ", "Percussive Organ", "Rock Organ", "Church Organ",
    "Reed Organ", "Accordion", "Harmonica", "Tango Accordion",
    "Acoustic Guitar (nylon)", "Acoustic Guitar (steel)", "Electric Guitar (jazz)", "Electric Guitar (clean)",
    "Electric Guitar (muted)", "Overdriven Guitar", "Distortion Guitar", "Guitar harmonics",
    "Acoustic Bass", "Electric Bass (finger)", "Electric Bass (pick)", "Fretless Bass",
    "Slap Bass 1", "Slap Bass 2", "Synth Bass 1", "Synth Bass 2",
    "Violin", "Viola", "Cello", "Contrabass",
    "Tremolo Strings", "Pizzicato Strings", "Orchestral Harp", "Timpani",
    "String Ensemble 1", "String Ensemble 2", "SynthStrings 1", "SynthStrings 2",
    "Choir Aahs", "Voice Oohs", "Synth Voice", "Orchestra Hit",
    "Trumpet", "Trombone", "Tuba", "Muted Trumpet",
    "French Horn", "Brass Section", "SynthBrass 1", "SynthBrass 2",
    "Soprano Sax", "Alto Sax", "Tenor Sax", "Baritone Sax",
    "Oboe", "English Horn", "Bassoon", "Clarinet",
    "Piccolo", "Flute", "Recorder", "Pan Flute",
    "Blown Bottle", "Shakuhachi", "Whistle", "Ocarina",
    "Lead 1 (square)", "Lead 2 (sawtooth)", "Lead 3 (calliope)", "Lead 4 (chiff)",
    "Lead 5 (charang)", "Lead 6 (voice)", "Lead 7 (fifths)", "Lead 8 (bass + lead)",
    "Pad 1 (new age)", "Pad 2 (warm)", "Pad 3 (polysynth)", "Pad 4 (choir)",
    "Pad 5 (bowed)", "Pad 6 (metallic)", "Pad 7 (halo)", "Pad 8 (sweep)",
    "FX 1 (rain)", "FX 2 (soundtrack)", "FX 3 (crystal)", "FX 4 (atmosphere)",
    "FX 5 (brightness)", "FX 6 (goblins)", "FX 7 (echoes)", "FX 8 (sci-fi)",
    "Sitar", "Banjo", "Shamisen", "Koto",
    "Kalimba", "Bag pipe", "Fiddle", "Shanai",
    "Tinkle Bell", "Agogo", "Steel Drums", "Woodblock",
    "Taiko Drum", "Melodic Tom", "Synth Drum", "Reverse Cymbal",
    "Guitar Fret Noise", "Breath Noise", "Seashore", "Bird Tweet",
    "Telephone Ring", "Helicopter", "Applause", "Gunshot"
  ];

  function getSoundPathForProgram(program, isPercussion) {
    if (isPercussion) {
      return "Drums/Drums/Drumkit";
    }
    if (program >= 0 && program <= 3) return "Orchestra/Keyboard/Acoustic Piano";
    if (program >= 4 && program <= 5) return "Orchestra/Keyboard/Electric Piano";
    if (program >= 6 && program <= 7) return "Orchestra/Keyboard/Clavinet";
    if (program >= 16 && program <= 20) return "Orchestra/Keyboard/Organ";
    if (program === 24) return "Stringed/Acoustic Guitars/Nylon Guitar";
    if (program === 25) return "Stringed/Acoustic Guitars/Steel Guitar";
    if (program === 26) return "Stringed/Electric Guitars/Jazz Guitar";
    if (program === 27 || program === 28) return "Stringed/Electric Guitars/Clean Guitar";
    if (program === 29) return "Stringed/Electric Guitars/Overdrive Guitar";
    if (program === 30 || program === 31) return "Stringed/Electric Guitars/Distortion Guitar";
    if (program === 32) return "Stringed/Basses/Acoustic Bass";
    if (program === 33 || program === 34) return "Stringed/Basses/Clean Bass";
    if (program === 35) return "Stringed/Basses/Fretless Bass";
    if (program === 36 || program === 37) return "Stringed/Basses/Slap Bass";
    if (program >= 38 && program <= 39) return "Stringed/Basses/Synth Bass";
    if (program >= 40 && program <= 51) return "Orchestra/Strings/Violin";
    if (program >= 52 && program <= 55) return "Orchestra/Other/Singer";
    if (program >= 56 && program <= 63) return "Orchestra/Brass/Trumpet";
    if (program >= 64 && program <= 79) return "Orchestra/Winds/Flute";
    if (program >= 80 && program <= 95) return "Orchestra/Synth/Lead";
    if (program === 105) return "Stringed/Other Stringed Instruments/Banjo";
    return "Stringed/Electric Guitars/Clean Guitar";
  }

  function getIconIdForProgram(program, isPercussion) {
    if (isPercussion) return 18;
    if (program === 24) return 23;
    if (program === 25) return 1;
    if (program >= 26 && program <= 31) return 4;
    if (program >= 32 && program <= 39) return 5;
    if (program >= 0 && program <= 7) return 10;
    if (program >= 40 && program <= 51) return 11;
    if (program >= 52 && program <= 55) return 16;
    if (program >= 56 && program <= 63) return 13;
    if (program >= 64 && program <= 79) return 15;
    if (program >= 80 && program <= 95) return 12;
    if (program === 105) return 8;
    return 4;
  }

  function getInstrumentSetMeta(program, isPercussion) {
    if (isPercussion) {
      return { name: "Drums", type: "drumKit", lineCount: 5 };
    }
    if (program === 24) return { name: "Nylon Guitar", type: "nylonGuitar", lineCount: 5 };
    if (program === 25) return { name: "Steel Guitar", type: "steelGuitar", lineCount: 5 };
    if (program >= 26 && program <= 31) {
      return { name: "Electric Guitar", type: "electricGuitar", lineCount: 5 };
    }
    if (program >= 32 && program <= 39) {
      return { name: "Electric Bass", type: "electricBass", lineCount: 5 };
    }
    if (program >= 0 && program <= 7) {
      return { name: "Acoustic Piano", type: "acousticPiano", lineCount: 5 };
    }
    return { name: "Electric Guitar", type: "electricGuitar", lineCount: 5 };
  }

  // Standard GM drum kit definitions for Guitar Pro 7/8 InstrumentSet
  const BASE_DRUM_ELEMENTS = [
    {
      name: "Kick",
      type: "kick",
      soundbankName: "Master-Kick",
      articulations: [
        { name: "Kick (hit)", line: 3, heads: "noteheadBlack noteheadHalf noteheadWhole", midi: 36, inputs: [36], rse: "stick.hit.hit" },
        { name: "Acoustic Bass Drum", line: 3, heads: "noteheadBlack noteheadHalf noteheadWhole", midi: 35, inputs: [35], rse: "stick.hit.hit" }
      ]
    },
    {
      name: "Snare",
      type: "snare",
      soundbankName: "Master-Snare",
      articulations: [
        { name: "Snare (hit)", line: 1, heads: "noteheadBlack noteheadHalf noteheadWhole", midi: 38, inputs: [38], rse: "stick.hit.hit" },
        { name: "Snare (side stick)", line: 1, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 37, inputs: [37], rse: "stick.hit.sidestick" },
        { name: "Snare (rim shot)", line: 1, heads: "noteheadDiamondBlack noteheadDiamondHalf noteheadDiamondWhole", midi: 40, inputs: [40, 91], rse: "stick.hit.rimshot" }
      ]
    },
    {
      name: "Hi-Hat",
      type: "hiHat",
      soundbankName: "Master-Hihat",
      articulations: [
        { name: "Hi-Hat (closed)", line: -2, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 42, inputs: [42], rse: "stick.hit.closed" },
        { name: "Hi-Hat (pedal)", line: 4, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 44, inputs: [44], rse: "pedal.close" },
        { name: "Hi-Hat (open)", line: -2, heads: "noteheadCircleX noteheadCircleX noteheadCircleX", midi: 46, inputs: [46], rse: "stick.hit.open" }
      ]
    },
    {
      name: "Toms",
      type: "tom",
      soundbankName: "Master-Toms",
      articulations: [
        { name: "High Tom", line: -1, heads: "noteheadBlack noteheadHalf noteheadWhole", midi: 50, inputs: [50], rse: "stick.hit.hit" },
        { name: "Hi-Mid Tom", line: 0, heads: "noteheadBlack noteheadHalf noteheadWhole", midi: 48, inputs: [48], rse: "stick.hit.hit" },
        { name: "Low-Mid Tom", line: 0, heads: "noteheadBlack noteheadHalf noteheadWhole", midi: 47, inputs: [47], rse: "stick.hit.hit" },
        { name: "Low Tom", line: 2, heads: "noteheadBlack noteheadHalf noteheadWhole", midi: 45, inputs: [45], rse: "stick.hit.hit" },
        { name: "High Floor Tom", line: 2, heads: "noteheadBlack noteheadHalf noteheadWhole", midi: 43, inputs: [43], rse: "stick.hit.hit" },
        { name: "Low Floor Tom", line: 3, heads: "noteheadBlack noteheadHalf noteheadWhole", midi: 41, inputs: [41], rse: "stick.hit.hit" }
      ]
    },
    {
      name: "Cymbals",
      type: "cymbal",
      soundbankName: "Master-Cymbals",
      articulations: [
        { name: "Crash Cymbal 1", line: -3, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 49, inputs: [49], rse: "stick.hit.hit" },
        { name: "Crash Cymbal 2", line: -3, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 57, inputs: [57], rse: "stick.hit.hit" },
        { name: "Ride Cymbal 1", line: -2, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 51, inputs: [51], rse: "stick.hit.hit" },
        { name: "Ride Bell", line: -2, heads: "noteheadDiamondBlack noteheadDiamondHalf noteheadDiamondWhole", midi: 53, inputs: [53], rse: "stick.hit.bell" },
        { name: "Ride Cymbal 2", line: -2, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 59, inputs: [59], rse: "stick.hit.hit" },
        { name: "Chinese Cymbal", line: -3, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 52, inputs: [52], rse: "stick.hit.hit" },
        { name: "Splash Cymbal", line: -3, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 55, inputs: [55], rse: "stick.hit.hit" }
      ]
    },
    {
      name: "Percussion",
      type: "percussion",
      soundbankName: "Master-Percussion",
      articulations: [
        { name: "Hand Clap", line: 1, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 39, inputs: [39], rse: "stick.hit.hit" },
        { name: "Tambourine", line: -1, heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash", midi: 54, inputs: [54], rse: "stick.hit.hit" },
        { name: "Cowbell", line: -1, heads: "noteheadTriangleUpBlack noteheadTriangleUpHalf noteheadTriangleUpWhite", midi: 56, inputs: [56], rse: "stick.hit.hit" }
      ]
    }
  ];

  function buildDrumKitCatalog(track) {
    const elements = BASE_DRUM_ELEMENTS.map((el) => ({
      ...el,
      articulations: el.articulations.map((art) => ({ ...art, inputs: art.inputs.slice() }))
    }));
    const midiToIndex = new Map();
    let idx = 0;
    for (const el of elements) {
      for (const art of el.articulations) {
        for (const m of art.inputs) {
          if (!midiToIndex.has(m)) {
            midiToIndex.set(m, idx);
          }
        }
        idx += 1;
      }
    }

    // Collect any extra drum MIDI numbers present in the track
    const extraElement = {
      name: "Other Percussion",
      type: "percussion",
      soundbankName: "",
      articulations: []
    };
    const measures = Array.isArray(track?.measures) ? track.measures : [];
    for (const measure of measures) {
      const voices = Array.isArray(measure?.voices) ? measure.voices : [];
      for (const voice of voices) {
        const beats = Array.isArray(voice?.beats) ? voice.beats : [];
        for (const beat of beats) {
          const notes = Array.isArray(beat?.notes) ? beat.notes : [];
          for (const note of notes) {
            if (!note || note.rest) {
              continue;
            }
            const midi = clampInt(note.fret, 0, 127, 38);
            if (!midiToIndex.has(midi)) {
              extraElement.articulations.push({
                name: `Percussion ${midi}`,
                line: 0,
                heads: "noteheadXBlack noteheadXOrnate noteheadCircleSlash",
                midi,
                inputs: [midi],
                rse: ""
              });
              midiToIndex.set(midi, idx);
              idx += 1;
            }
          }
        }
      }
    }

    if (extraElement.articulations.length > 0) {
      elements.push(extraElement);
    }

    return { elements, midiToIndex };
  }

  function isPercussionTrack(track) {
    if (!track) {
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

  function resolveBaseTuning(track, isPercussion) {
    if (isPercussion) {
      return [0, 0, 0, 0, 0, 0];
    }
    if (Array.isArray(track?.tuning) && track.tuning.length > 0) {
      return track.tuning.map((n) => clampInt(n, 0, 127, 40));
    }
    const instId = Number(track?.instrumentId);
    const label = `${track?.instrument || ""} ${track?.name || ""}`;
    if ((instId >= 32 && instId <= 39) || /\bbass\b/i.test(label)) {
      const strCount = Number(track?.strings) === 5 ? 5 : 4;
      return strCount === 5 ? [43, 38, 33, 28, 23] : [43, 38, 33, 28];
    }
    return [64, 59, 55, 50, 45, 40];
  }

  function resolveMidiProgram(track, isPercussion) {
    if (isPercussion) {
      return 0;
    }
    const raw = Number(track?.instrumentId);
    if (Number.isFinite(raw) && raw >= 0 && raw <= 127) {
      return Math.round(raw);
    }
    const label = `${track?.instrument || ""} ${track?.name || ""}`;
    if (/\bbass\b/i.test(label)) {
      return 33;
    }
    if (/\bacoustic\b/i.test(label)) {
      return 25;
    }
    if (/\bclean\b/i.test(label)) {
      return 27;
    }
    if (/\bpiano|keyboard\b/i.test(label)) {
      return 0;
    }
    return 30;
  }

  function mapNoteValue(typeNum) {
    switch (Number(typeNum)) {
      case 1:
        return "Whole";
      case 2:
        return "Half";
      case 4:
        return "Quarter";
      case 8:
        return "Eighth";
      case 16:
        return "16th";
      case 32:
        return "32nd";
      case 64:
        return "64th";
      case 128:
        return "128th";
      case 256:
        return "256th";
      default:
        return "Quarter";
    }
  }

  const TUPLET_DENOMINATORS = {
    2: 3,
    3: 2,
    4: 3,
    5: 4,
    6: 4,
    7: 4,
    9: 8,
    10: 8,
    11: 8,
    12: 8,
    13: 8
  };

  function resolveBeatRhythm(beat) {
    const rawType = Number(beat?.type);
    const typeVal =
      Number.isFinite(rawType) && rawType > 0
        ? rawType
        : Number.isFinite(Number(beat?.duration?.[1])) && Number(beat.duration[1]) > 0
          ? Number(beat.duration[1])
          : 4;
    const noteValue = mapNoteValue(typeVal);
    const dots = clampInt(beat?.dots ?? (beat?.dotted ? 1 : 0), 0, 2, 0);

    let tupletNum = 1;
    let tupletDen = 1;

    if (beat?.tuplet && typeof beat.tuplet === "object") {
      const n = Number(beat.tuplet.num ?? beat.tuplet.numerator);
      const d = Number(beat.tuplet.den ?? beat.tuplet.denominator);
      if (Number.isFinite(n) && Number.isFinite(d) && n > 1 && d > 0) {
        tupletNum = Math.round(n);
        tupletDen = Math.round(d);
      }
    } else if (Number.isFinite(Number(beat?.tuplet)) && Number(beat.tuplet) > 1) {
      tupletNum = Math.round(Number(beat.tuplet));
      tupletDen = TUPLET_DENOMINATORS[tupletNum] || 2;
    } else if (
      Array.isArray(beat?.duration) &&
      beat.duration.length === 2 &&
      Number(beat.duration[0]) > 0 &&
      Number(beat.duration[1]) > 0
    ) {
      // Exact rational inference:
      // actual = dur[0] / dur[1]
      // base = (1 / typeVal) * dotFactor, where dotFactor = (2^(dots+1)-1) / 2^dots
      // base / actual = tupletNum / tupletDen
      const durNum = Math.round(Number(beat.duration[0]));
      const durDen = Math.round(Number(beat.duration[1]));
      const dotNum = dots === 0 ? 1 : dots === 1 ? 3 : 7;
      const dotDen = dots === 0 ? 1 : dots === 1 ? 2 : 4;
      const ratioNum = durDen * dotNum;
      const ratioDen = durNum * typeVal * dotDen;
      const div = gcd(ratioNum, ratioDen);
      const n = ratioNum / div;
      const d = ratioDen / div;
      if (n !== d && n >= 2 && n <= 32 && d >= 1 && d <= 32) {
        tupletNum = n;
        tupletDen = d;
      }
    }

    return {
      noteValue,
      dots,
      tupletNum,
      tupletDen
    };
  }

  function mapDynamic(velocityStr) {
    if (typeof velocityStr !== "string") {
      return "MF";
    }
    const upper = velocityStr.trim().toUpperCase();
    if (["PPP", "PP", "P", "MP", "MF", "F", "FF", "FFF"].includes(upper)) {
      return upper;
    }
    return "MF";
  }

  function mapSlideFlags(slideValue) {
    if (!slideValue) {
      return 0;
    }
    if (typeof slideValue === "number" && Number.isFinite(slideValue)) {
      return Math.round(slideValue);
    }
    const values = Array.isArray(slideValue) ? slideValue : [slideValue];
    let flags = 0;
    for (const item of values) {
      const s = String(item || "").toLowerCase();
      if (s === "shift") flags |= 1;
      else if (s === "legato") flags |= 2;
      else if (s === "downwards" || s === "outdown") flags |= 4;
      else if (s === "upwards" || s === "outup") flags |= 8;
      else if (s === "below" || s === "intofrombelow") flags |= 16;
      else if (s === "above" || s === "intofromabove") flags |= 32;
      else if (s === "belowlegato") flags |= 16 | 2;
      else if (s === "belowshift") flags |= 16 | 1;
      else if (s === "abovelegato") flags |= 32 | 2;
      else if (s === "aboveshift") flags |= 32 | 1;
    }
    return flags;
  }

  function scaleBendOffset(pos) {
    const num = Number(pos);
    if (!Number.isFinite(num)) {
      return 0;
    }
    const clamped = Math.max(0, Math.min(60, num));
    return Math.round(((clamped / 60) * 100) * 100) / 100;
  }

  function normalizeBendPoints(rawPoints, fallbackTone) {
    if (Array.isArray(rawPoints) && rawPoints.length >= 2) {
      return rawPoints.slice(0, 4).map((pt) => ({
        offset: scaleBendOffset(pt?.position ?? 0),
        value: Math.round(Number(pt?.tone ?? fallbackTone ?? 0) || 0)
      }));
    }
    const tone = Math.round(Number(fallbackTone ?? 100) || 100);
    return [
      { offset: 0, value: 0 },
      { offset: 100, value: tone }
    ];
  }

  function pickBendFourPoints(points) {
    const origin = points[0];
    const dest = points[points.length - 1];
    let mid1;
    let mid2;
    if (points.length >= 4) {
      mid1 = points[1];
      mid2 = points[2];
    } else if (points.length === 3) {
      mid1 = points[1];
      mid2 = points[1];
    } else {
      mid1 = {
        offset: (origin.offset + dest.offset) / 2,
        value: (origin.value + dest.value) / 2
      };
      mid2 = mid1;
    }
    return { origin, mid1, mid2, dest };
  }

  function resolvePlayerMixerEntry(mixerTracks, partId, trackIndex) {
    if (!mixerTracks || typeof mixerTracks !== "object") {
      return null;
    }
    if (partId !== undefined && partId !== null) {
      if (mixerTracks[partId] && typeof mixerTracks[partId] === "object") {
        return mixerTracks[partId];
      }
      const strKey = String(partId);
      if (mixerTracks[strKey] && typeof mixerTracks[strKey] === "object") {
        return mixerTracks[strKey];
      }
    }
    const idxKey = String(trackIndex);
    if (mixerTracks[idxKey] && typeof mixerTracks[idxKey] === "object") {
      return mixerTracks[idxKey];
    }
    return null;
  }

  function normalizeTempoBpm(rawTempoEntry, speedPercent) {
    const rawBpm = Number(rawTempoEntry?.bpm);
    const rawType = Number(rawTempoEntry?.type);
    let quarterBpm = Number.isFinite(rawBpm) && rawBpm > 0 ? rawBpm : 120;
    if (Number.isFinite(rawType) && rawType > 0 && rawType !== 4) {
      quarterBpm = quarterBpm * (4 / rawType);
    }
    const speedFactor = clampInt(speedPercent ?? 100, 15, 200, 100) / 100;
    return clampInt(quarterBpm * speedFactor, 15, 480, 120);
  }

  // --- Main GPIF XML Serializer --------------------------------------------

  function buildGpifXml(songData, playerState = {}) {
    const rawTracks = Array.isArray(songData?.tracks) ? songData.tracks : [];
    const speed = clampInt(playerState?.speed ?? 100, 15, 200, 100);
    const transpose = clampInt(playerState?.transpose ?? 0, -24, 24, 0);
    const mixerTracks =
      playerState?.mixerTracks && typeof playerState.mixerTracks === "object"
        ? playerState.mixerTracks
        : {};

    const nMeasures = Math.max(
      1,
      rawTracks.reduce(
        (max, t) => Math.max(max, Array.isArray(t?.measures) ? t.measures.length : 0),
        0
      )
    );

    // Pick the track with the most measures for shared MasterBar metadata
    let refTrack = rawTracks[0] || null;
    for (const t of rawTracks) {
      const len = Array.isArray(t?.measures) ? t.measures.length : 0;
      const refLen = Array.isArray(refTrack?.measures) ? refTrack.measures.length : 0;
      if (len > refLen) {
        refTrack = t;
      }
    }

    // Prepare per-track normalized metadata
    let nextMidiChannel = 0;
    const allocMidiChannel = () => {
      if (nextMidiChannel === 9) {
        nextMidiChannel = 10;
      }
      const ch = nextMidiChannel % 16;
      nextMidiChannel += 1;
      return ch === 9 ? 10 : ch;
    };

    const trackInfos = rawTracks.map((track, ti) => {
      const isPercussion = isPercussionTrack(track);
      const baseTuning = resolveBaseTuning(track, isPercussion);
      const effectiveTuning = isPercussion
        ? baseTuning
        : baseTuning.map((p) => clampInt(p + transpose, 0, 127, p));
      const capo = isPercussion ? 0 : clampInt(track?.capo ?? 0, 0, 24, 0);
      const fretCount = clampInt(track?.frets ?? 24, 12, 36, 24);
      const program = resolveMidiProgram(track, isPercussion);
      const mixerEntry = resolvePlayerMixerEntry(mixerTracks, track?.partId, ti);
      const mixerType =
        typeof mixerEntry?.type === "string" ? mixerEntry.type.toLowerCase() : "none";
      const playbackState =
        mixerType === "solo" ? "Solo" : mixerType === "mute" ? "Mute" : "Default";
      const mixerVolume = clampInt(mixerEntry?.volume ?? 100, 0, 100, 100);
      const volNorm = ((mixerVolume / 100) * 0.75).toFixed(4);
      const primaryChannel = isPercussion ? 9 : allocMidiChannel();
      const secondaryChannel = primaryChannel;
      const soundPath = getSoundPathForProgram(program, isPercussion);
      const soundLabel = isPercussion ? "Drumkit" : GM_NAMES[program] || "Clean Guitar";
      const iconId = getIconIdForProgram(program, isPercussion);
      const instrumentSet = getInstrumentSetMeta(program, isPercussion);
      const drumCatalog = isPercussion ? buildDrumKitCatalog(track) : null;
      const name = String(track?.name || track?.instrument || `Track ${ti + 1}`);
      const shortName = name.slice(0, 12);

      return {
        index: ti,
        raw: track,
        isPercussion,
        tuning: effectiveTuning,
        capo,
        fretCount,
        program,
        playbackState,
        volNorm,
        primaryChannel,
        secondaryChannel,
        soundPath,
        soundLabel,
        iconId,
        instrumentSet,
        drumCatalog,
        name,
        shortName
      };
    });

    // Collect tempo automations across tracks
    const tempoMap = new Map();
    for (const info of trackInfos) {
      const tempoEvents = info.raw?.automations?.tempo;
      if (!Array.isArray(tempoEvents)) {
        continue;
      }
      for (const evt of tempoEvents) {
        if (!evt || typeof evt !== "object") {
          continue;
        }
        const meas = clampInt(evt.measure ?? 0, 0, nMeasures - 1, 0);
        const pos = Number.isFinite(Number(evt.position)) ? Number(evt.position) : 0;
        const key = `${meas}:${pos}`;
        if (!tempoMap.has(key)) {
          tempoMap.set(key, {
            measure: meas,
            position: pos,
            bpm: normalizeTempoBpm(evt, speed),
            visible: evt.visible !== false
          });
        }
      }
    }
    if (!tempoMap.has("0:0")) {
      const initialRaw = songData?.tempo ? { bpm: songData.tempo, type: 4 } : { bpm: 120, type: 4 };
      tempoMap.set("0:0", {
        measure: 0,
        position: 0,
        bpm: normalizeTempoBpm(initialRaw, speed),
        visible: true
      });
    }
    const sortedTempos = Array.from(tempoMap.values()).sort(
      (a, b) => a.measure - b.measure || a.position - b.position
    );

    // Build state notice summary
    const stateNotes = [];
    if (songData?.songId) {
      stateNotes.push(`Songsterr ID: ${songData.songId}`);
    }
    if (songData?.revisionId) {
      stateNotes.push(`Revision: ${songData.revisionId}`);
    }
    if (speed !== 100) {
      stateNotes.push(`Speed: ${speed}%`);
    }
    if (transpose !== 0) {
      stateNotes.push(`Transpose: ${transpose > 0 ? `+${transpose}` : transpose} st`);
    }
    const soloed = trackInfos.filter((t) => t.playbackState === "Solo").map((t) => t.name);
    const muted = trackInfos.filter((t) => t.playbackState === "Mute").map((t) => t.name);
    if (soloed.length > 0) {
      stateNotes.push(`Solo: ${soloed.join(", ")}`);
    }
    if (muted.length > 0) {
      stateNotes.push(`Mute: ${muted.join(", ")}`);
    }

    // --- Two-pass track/bar/voice/beat/note assembly -----------------------

    let nextBarId = 0;
    let nextVoiceId = 0;
    let nextBeatId = 0;
    let nextNoteId = 0;
    const rhythmLookup = new Map();
    const rhythmsXml = [];

    function getOrCreateRhythmId(rhythmSpec) {
      const key = `${rhythmSpec.noteValue}_${rhythmSpec.dots}_${rhythmSpec.tupletNum}_${rhythmSpec.tupletDen}`;
      if (rhythmLookup.has(key)) {
        return rhythmLookup.get(key);
      }
      const id = String(rhythmLookup.size);
      rhythmLookup.set(key, id);

      const parts = [`<Rhythm id="${id}">`];
      if (rhythmSpec.tupletNum > 1 && rhythmSpec.tupletDen > 0 && rhythmSpec.tupletNum !== rhythmSpec.tupletDen) {
        parts.push(
          `<PrimaryTuplet num="${rhythmSpec.tupletNum}" den="${rhythmSpec.tupletDen}"/>`
        );
      }
      if (rhythmSpec.dots > 0) {
        parts.push(`<AugmentationDot count="${rhythmSpec.dots}"/>`);
      }
      parts.push(`<NoteValue>${rhythmSpec.noteValue}</NoteValue>`);
      parts.push(`</Rhythm>`);
      rhythmsXml.push(parts.join(""));
      return id;
    }

    // Track per-measure bar IDs for <MasterBars>
    const barIdsByMeasure = Array.from({ length: nMeasures }, () => []);
    const barModels = [];
    const voiceModels = [];
    const beatModels = [];
    const noteModels = [];

    for (const trackInfo of trackInfos) {
      const trackMeasures = Array.isArray(trackInfo.raw?.measures) ? trackInfo.raw.measures : [];
      // Persist across measures per voice slot (0..3) so cross-bar ties and HOPOs resolve
      const lastNoteByVoiceAndString = [new Map(), new Map(), new Map(), new Map()];

      for (let mi = 0; mi < nMeasures; mi += 1) {
        const barId = nextBarId;
        nextBarId += 1;
        barIdsByMeasure[mi].push(barId);

        const smeas = trackMeasures[mi] || null;
        const rawVoices = smeas && !smeas.rest && Array.isArray(smeas.voices) ? smeas.voices : [];
        const voiceSlots = ["-1", "-1", "-1", "-1"];

        for (let vi = 0; vi < 4; vi += 1) {
          const sv = rawVoices[vi] || null;
          const rawBeats = sv && !sv.rest && Array.isArray(sv.beats) ? sv.beats : [];

          let beatsToEmit = rawBeats;
          if (beatsToEmit.length === 0) {
            if (vi !== 0) {
              continue;
            }
            // Voice 0 must always contain at least one rest beat
            beatsToEmit = [{ rest: true, type: 1 }];
          }

          const voiceId = nextVoiceId;
          nextVoiceId += 1;
          voiceSlots[vi] = String(voiceId);

          const voiceBeatIds = [];
          const lastNoteByString = lastNoteByVoiceAndString[vi];

          for (const sb of beatsToEmit) {
            if (!sb || typeof sb !== "object") {
              continue;
            }
            const beatId = nextBeatId;
            nextBeatId += 1;
            voiceBeatIds.push(beatId);

            const rhythmSpec = resolveBeatRhythm(sb);
            const rhythmId = getOrCreateRhythmId(rhythmSpec);

            const rawNotes = Array.isArray(sb.notes) ? sb.notes : [];
            const isRest = Boolean(sb.rest) || rawNotes.every((n) => !n || n.rest);

            const beatNoteIds = [];
            const usedStrings = new Set();

            if (!isRest) {
              for (const sn of rawNotes) {
                if (!sn || sn.rest) {
                  continue;
                }
                const sIdx = clampInt(sn.string ?? 0, 0, 12, 0);
                let gpifString;
                let midi;
                let fret;
                let articulationIdx = 0;

                if (trackInfo.isPercussion) {
                  // On drum tracks, Songsterr stores MIDI drum number in fret
                  const drumMidi = clampInt(sn.fret ?? 38, 0, 127, 38);
                  gpifString = sIdx;
                  if (usedStrings.has(gpifString)) {
                    gpifString = 0;
                    while (usedStrings.has(gpifString) && gpifString < 16) {
                      gpifString += 1;
                    }
                  }
                  usedStrings.add(gpifString);
                  fret = drumMidi;
                  midi = drumMidi;
                  articulationIdx = trackInfo.drumCatalog.midiToIndex.get(drumMidi) ?? 0;
                } else {
                  const stringCount = trackInfo.tuning.length;
                  if (sIdx < 0 || sIdx >= stringCount) {
                    continue;
                  }
                  // Songsterr: 0 = highest string; GPIF: 0 = lowest string
                  gpifString = stringCount - 1 - sIdx;
                  if (usedStrings.has(gpifString)) {
                    continue;
                  }
                  usedStrings.add(gpifString);

                  const prevOnString = lastNoteByString.get(gpifString) || null;
                  const rawFret = Number(sn.fret);
                  fret = Number.isFinite(rawFret)
                    ? clampInt(rawFret, 0, 36, 0)
                    : prevOnString
                      ? prevOnString.fret
                      : 0;
                  midi = clampInt(
                    trackInfo.tuning[sIdx] + trackInfo.capo + fret,
                    0,
                    127,
                    60
                  );
                }

                const noteId = nextNoteId;
                nextNoteId += 1;
                beatNoteIds.push(noteId);

                const prevNote = lastNoteByString.get(gpifString) || null;
                const isTieDest = Boolean(sn.tie);

                const noteModel = {
                  id: noteId,
                  isPercussion: trackInfo.isPercussion,
                  gpifString,
                  fret,
                  midi,
                  articulationIdx,
                  tieOrigin: false,
                  tieDest: isTieDest,
                  hopoOrigin: false,
                  hopoDest: false,
                  _hp: Boolean(sn.hp),
                  dead: Boolean(sn.dead),
                  ghost: Boolean(sn.ghost),
                  letRing: Boolean(sn.letRing || sb.letRing),
                  palmMute: Boolean(sn.palmMute || sb.palmMute),
                  staccato: Boolean(sn.staccato),
                  accentuated: clampInt(sn.accentuated ?? 0, 0, 2, 0),
                  vibrato: sn.wideVibrato ? "Wide" : sn.vibrato ? "Slight" : null,
                  harmonic: sn.harmonic || null,
                  harmonicFret: sn.harmonicFret ?? null,
                  slideFlags: mapSlideFlags(sn.slide),
                  bend: sn.bend && typeof sn.bend === "object" ? sn.bend : null,
                  tapped: Boolean(sb.tapping),
                  trill: sn.trill ? fret + 2 : -1
                };

                if (prevNote) {
                  if (isTieDest) {
                    prevNote.tieOrigin = true;
                  } else if (prevNote._hp) {
                    prevNote.hopoOrigin = true;
                    noteModel.hopoDest = true;
                  }
                }

                lastNoteByString.set(gpifString, noteModel);
                noteModels.push(noteModel);
              }
            } else {
              lastNoteByString.clear();
            }

            beatModels.push({
              id: beatId,
              dynamic: mapDynamic(sb.velocity),
              rhythmId,
              noteIds: beatNoteIds,
              graceNote: sb.graceNote || null,
              tremolo: sb.tremolo || null,
              text: [
                sb.chord && typeof sb.chord === "object" ? sb.chord.text : null,
                sb.text && typeof sb.text === "object"
                  ? sb.text.text
                  : typeof sb.text === "string"
                    ? sb.text
                    : null
              ]
                .filter(Boolean)
                .join(" "),
              vibrato: sb.vibratoWithTremoloBar
                ? "Wide"
                : sb.vibrato
                  ? "Slight"
                  : null,
              whammy:
                sb.tremoloBar && typeof sb.tremoloBar === "object" ? sb.tremoloBar : null,
              brush: sb.upStroke || sb.brushStroke === "up"
                ? "Up"
                : sb.downStroke || sb.brushStroke === "down"
                  ? "Down"
                  : null,
              pickStroke:
                sb.pickStroke === "up" ? "Up" : sb.pickStroke === "down" ? "Down" : null,
              slap: Boolean(sb.slap),
              pop: Boolean(sb.pop)
            });
          }

          voiceModels.push({
            id: voiceId,
            beatIds: voiceBeatIds
          });
        }

        const clef = trackInfo.isPercussion
          ? "Neutral"
          : trackInfo.program >= 32 && trackInfo.program <= 39
            ? "F4"
            : "G2";

        barModels.push({
          id: barId,
          voiceSlots,
          clef
        });
      }
    }

    // --- Assemble XML Document ---------------------------------------------

    const out = [];
    out.push('<?xml version="1.0" encoding="utf-8"?>');
    out.push("<GPIF>");
    out.push("<GPVersion>8.1.3</GPVersion>");
    out.push('<GPRevision required="12024" recommended="13000">13007</GPRevision>');
    out.push("<Encoding><EncodingDescription>GP8</EncodingDescription></Encoding>");

    // <Score>
    out.push("<Score>");
    out.push(`<Title>${cdata(songData?.title || "Untitled")}</Title>`);
    out.push(`<SubTitle>${cdata("")}</SubTitle>`);
    out.push(`<Artist>${cdata(songData?.artist || "Unknown")}</Artist>`);
    out.push(`<Album>${cdata("")}</Album>`);
    out.push(`<Words>${cdata("")}</Words>`);
    out.push(`<Music>${cdata("")}</Music>`);
    out.push(`<WordsAndMusic>${cdata("")}</WordsAndMusic>`);
    out.push(`<Copyright>${cdata("")}</Copyright>`);
    out.push(`<Tabber>${cdata("Songsterr Helper")}</Tabber>`);
    out.push(`<Instructions>${cdata("")}</Instructions>`);
    out.push(`<Notices>${cdata(stateNotes.join(" | "))}</Notices>`);
    out.push(`<FirstPageHeader>${cdata("")}</FirstPageHeader>`);
    out.push(`<FirstPageFooter>${cdata("")}</FirstPageFooter>`);
    out.push(`<PageHeader>${cdata("")}</PageHeader>`);
    out.push(`<PageFooter>${cdata("")}</PageFooter>`);
    out.push("<ScoreSystemsDefaultLayout>4</ScoreSystemsDefaultLayout>");
    out.push("<ScoreSystemsLayout>4</ScoreSystemsLayout>");
    out.push("<ScoreZoomPolicy>Value</ScoreZoomPolicy>");
    out.push("<ScoreZoom>1</ScoreZoom>");
    out.push("<MultiVoice>1&gt;</MultiVoice>");
    out.push("</Score>");

    // <MasterTrack>
    out.push("<MasterTrack>");
    out.push(`<Tracks>${trackInfos.map((t) => t.index).join(" ")}</Tracks>`);
    out.push("<Automations>");
    for (const t of sortedTempos) {
      out.push("<Automation>");
      out.push("<Type>Tempo</Type>");
      out.push("<Linear>false</Linear>");
      out.push(`<Bar>${t.measure}</Bar>`);
      out.push(`<Position>${t.position}</Position>`);
      out.push(`<Visible>${t.visible ? "true" : "false"}</Visible>`);
      out.push(`<Value>${t.bpm} 2</Value>`);
      out.push("</Automation>");
    }
    out.push("</Automations>");
    out.push("</MasterTrack>");

    out.push("<AudioTracks/>");

    // <Tracks>
    out.push("<Tracks>");
    for (const info of trackInfos) {
      out.push(`<Track id="${info.index}">`);
      out.push(`<Name>${cdata(info.name)}</Name>`);
      out.push(`<ShortName>${cdata(info.shortName)}</ShortName>`);
      out.push("<Color>219 102 102</Color>");
      out.push("<SystemsDefautLayout>3</SystemsDefautLayout>");
      out.push("<SystemsLayout>3</SystemsLayout>");
      out.push("<AutoBrush/>");
      out.push("<PalmMute>0</PalmMute>");
      out.push(
        `<PlayingStyle>${
          !info.isPercussion && info.program >= 24 && info.program <= 31
            ? "StringedPick"
            : "Default"
        }</PlayingStyle>`
      );
      out.push("<UseOneChannelPerString/>");
      out.push(`<IconId>${info.iconId}</IconId>`);

      // <InstrumentSet>
      out.push("<InstrumentSet>");
      out.push(`<Name>${escapeXml(info.instrumentSet.name)}</Name>`);
      out.push(`<Type>${escapeXml(info.instrumentSet.type)}</Type>`);
      out.push(`<LineCount>${info.instrumentSet.lineCount}</LineCount>`);
      out.push("<Elements>");
      if (info.isPercussion) {
        for (const el of info.drumCatalog.elements) {
          out.push("<Element>");
          out.push(`<Name>${escapeXml(el.name)}</Name>`);
          out.push(`<Type>${escapeXml(el.type)}</Type>`);
          out.push(`<SoundbankName>${escapeXml(el.soundbankName)}</SoundbankName>`);
          out.push("<Articulations>");
          for (const art of el.articulations) {
            out.push("<Articulation>");
            out.push(`<Name>${escapeXml(art.name)}</Name>`);
            out.push(`<StaffLine>${art.line}</StaffLine>`);
            out.push(`<Noteheads>${art.heads}</Noteheads>`);
            out.push("<TechniquePlacement>outside</TechniquePlacement>");
            out.push("<TechniqueSymbol/>");
            out.push(`<InputMidiNumbers>${art.inputs.join(" ")}</InputMidiNumbers>`);
            out.push(`<OutputRSESound>${escapeXml(art.rse)}</OutputRSESound>`);
            out.push(`<OutputMidiNumber>${art.midi}</OutputMidiNumber>`);
            out.push("</Articulation>");
          }
          out.push("</Articulations>");
          out.push("</Element>");
        }
      } else {
        out.push("<Element>");
        out.push("<Name>Pitched</Name>");
        out.push("<Type>pitched</Type>");
        out.push("<SoundbankName/>");
        out.push("<Articulations><Articulation>");
        out.push("<Name/>");
        out.push("<StaffLine>0</StaffLine>");
        out.push("<Noteheads>noteheadBlack noteheadHalf noteheadWhole</Noteheads>");
        out.push("<TechniquePlacement>outside</TechniquePlacement>");
        out.push("<TechniqueSymbol/>");
        out.push("<InputMidiNumbers/>");
        out.push("<OutputRSESound/>");
        out.push("<OutputMidiNumber>0</OutputMidiNumber>");
        out.push("</Articulation></Articulations>");
        out.push("</Element>");
      }
      out.push("</Elements>");
      out.push("</InstrumentSet>");

      out.push("<Transpose><Chromatic>0</Chromatic><Octave>0</Octave></Transpose>");
      out.push(
        `<RSE><ChannelStrip version="E56"><Parameters>0.5 0.5 0.5 0.5 0.5 0.5 0.5 0.5 0.5 1 0.5 0.5 ${info.volNorm} 0.5 0.5 0.5</Parameters></ChannelStrip></RSE>`
      );
      out.push("<ForcedSound>-1</ForcedSound>");
      out.push("<MidiConnection>");
      out.push("<Port>0</Port>");
      out.push(`<PrimaryChannel>${info.primaryChannel}</PrimaryChannel>`);
      out.push(`<SecondaryChannel>${info.secondaryChannel}</SecondaryChannel>`);
      out.push("<ForeOneChannelPerString>false</ForeOneChannelPerString>");
      out.push("</MidiConnection>");
      out.push(`<PlaybackState>${info.playbackState}</PlaybackState>`);
      out.push("<AudioEngineState>MIDI</AudioEngineState>");

      // <Staves>
      out.push("<Staves><Staff><Properties>");
      out.push(`<Property name="CapoFret"><Fret>${info.capo}</Fret></Property>`);
      out.push(`<Property name="FretCount"><Fret>${info.fretCount}</Fret></Property>`);

      const gpifPitches = info.tuning.slice().reverse().join(" ");
      const gpInstrument = info.isPercussion
        ? "Undefined"
        : info.tuning.length <= 5 || (info.program >= 32 && info.program <= 39)
          ? "Bass"
          : "Guitar";
      out.push('<Property name="Tuning">');
      out.push(`<Pitches>${gpifPitches}</Pitches>`);
      out.push(`<Label>${cdata("")}</Label>`);
      out.push("<LabelVisible>false</LabelVisible>");
      out.push(`<Instrument>${gpInstrument}</Instrument>`);
      out.push("</Property>");
      out.push('<Property name="PartialCapoFret"><Fret>0</Fret></Property>');
      out.push(
        `<Property name="PartialCapoStringFlags"><Bitset>${"0".repeat(
          info.tuning.length
        )}</Bitset></Property>`
      );
      out.push('<Property name="DiagramCollection"><Items/></Property>');
      out.push('<Property name="DiagramWorkingSet"><Items/></Property>');
      out.push("</Properties></Staff></Staves>");

      // <Sounds> & <Automations>
      out.push("<Sounds><Sound>");
      out.push(`<Name>${cdata(info.soundLabel)}</Name>`);
      out.push(`<Label>${cdata(info.soundLabel)}</Label>`);
      out.push(`<Path>${escapeXml(info.soundPath)}</Path>`);
      out.push("<Role>User</Role>");
      out.push(
        `<MIDI><LSB>0</LSB><MSB>0</MSB><Program>${info.program}</Program></MIDI>`
      );
      if (info.isPercussion) {
        out.push("<RSE><SoundbankPatch>Drumkit-Master</SoundbankPatch></RSE>");
      }
      out.push("</Sound></Sounds>");
      out.push("<Automations><Automation>");
      out.push("<Type>Sound</Type>");
      out.push("<Linear>false</Linear>");
      out.push("<Bar>0</Bar>");
      out.push("<Position>0</Position>");
      out.push("<Visible>true</Visible>");
      out.push(`<Value>${cdata(`${info.soundPath};${info.soundLabel};User`)}</Value>`);
      out.push("</Automation></Automations>");

      out.push("</Track>");
    }
    out.push("</Tracks>");

    // <MasterBars>
    out.push("<MasterBars>");
    let curSig = [4, 4];
    const refMeasures = Array.isArray(refTrack?.measures) ? refTrack.measures : [];
    for (let mi = 0; mi < nMeasures; mi += 1) {
      const sm = refMeasures[mi] || {};
      if (
        Array.isArray(sm.signature) &&
        sm.signature.length === 2 &&
        Number(sm.signature[0]) > 0 &&
        Number(sm.signature[1]) > 0
      ) {
        curSig = [Math.round(Number(sm.signature[0])), Math.round(Number(sm.signature[1]))];
      }

      out.push("<MasterBar>");
      out.push("<Key><AccidentalCount>0</AccidentalCount><Mode>Major</Mode><Sharps>Sharps</Sharps></Key>");
      out.push(`<Time>${curSig[0]}/${curSig[1]}</Time>`);
      out.push(`<Bars>${barIdsByMeasure[mi].join(" ")}</Bars>`);

      if (sm.doubleBarline) {
        out.push("<DoubleBar/>");
      }
      if (sm.marker && (typeof sm.marker === "string" || sm.marker.text)) {
        const markerText = typeof sm.marker === "string" ? sm.marker : sm.marker.text;
        out.push(`<Section><Letter/><Text>${cdata(markerText)}</Text></Section>`);
      }
      const repeatCount = Number(sm.repeat);
      const hasRepeatEnd = Number.isFinite(repeatCount) && repeatCount > 0;
      if (sm.repeatStart || hasRepeatEnd) {
        const startAttr = sm.repeatStart ? "true" : "false";
        const endAttr = hasRepeatEnd ? "true" : "false";
        const countAttr = hasRepeatEnd ? ` count="${Math.round(repeatCount)}"` : "";
        out.push(`<Repeat start="${startAttr}" end="${endAttr}"${countAttr}/>`);
      }
      if (sm.alternateEnding) {
        let endings = [];
        if (Array.isArray(sm.alternateEnding)) {
          endings = sm.alternateEnding
            .map((v) => Math.round(Number(v)))
            .filter((v) => Number.isFinite(v) && v > 0);
        } else if (Number.isFinite(Number(sm.alternateEnding))) {
          let bits = Math.round(Number(sm.alternateEnding));
          let bit = 0;
          while (bits > 0 && bit < 16) {
            if ((bits & (1 << bit)) !== 0) {
              endings.push(bit + 1);
              bits &= ~(1 << bit);
            }
            bit += 1;
          }
        }
        if (endings.length > 0) {
          out.push(`<AlternateEndings>${endings.join(" ")}</AlternateEndings>`);
        }
      }
      if (sm.tripletFeel === "8th") {
        out.push("<TripletFeel>Triplet8th</TripletFeel>");
      } else if (sm.tripletFeel === "16th") {
        out.push("<TripletFeel>Triplet16th</TripletFeel>");
      }

      out.push("</MasterBar>");
    }
    out.push("</MasterBars>");

    // <Bars>
    out.push("<Bars>");
    for (const bar of barModels) {
      out.push(`<Bar id="${bar.id}">`);
      out.push(`<Voices>${bar.voiceSlots.join(" ")}</Voices>`);
      out.push(`<Clef>${bar.clef}</Clef>`);
      out.push("</Bar>");
    }
    out.push("</Bars>");

    // <Voices>
    out.push("<Voices>");
    for (const voice of voiceModels) {
      out.push(`<Voice id="${voice.id}">`);
      out.push(`<Beats>${voice.beatIds.join(" ")}</Beats>`);
      out.push("</Voice>");
    }
    out.push("</Voices>");

    // <Beats>
    out.push("<Beats>");
    for (const beat of beatModels) {
      out.push(`<Beat id="${beat.id}">`);
      out.push(`<Dynamic>${beat.dynamic}</Dynamic>`);
      if (beat.tremolo) {
        const trem =
          beat.tremolo === "1/2" || beat.tremolo === "1/4" || beat.tremolo === "1/8"
            ? beat.tremolo
            : "1/8";
        out.push(`<Tremolo>${trem}</Tremolo>`);
      }
      if (beat.text) {
        out.push(`<FreeText>${cdata(beat.text)}</FreeText>`);
      }
      if (beat.graceNote) {
        out.push(
          `<GraceNotes>${
            beat.graceNote === "onBeat" ? "OnBeat" : "BeforeBeat"
          }</GraceNotes>`
        );
      }
      if (beat.whammy && Array.isArray(beat.whammy.points) && beat.whammy.points.length >= 2) {
        const { origin, mid1, mid2, dest } = pickBendFourPoints(
          normalizeBendPoints(beat.whammy.points, beat.whammy.tone ?? -100)
        );
        out.push(
          `<Whammy destinationOffset="${dest.offset}" destinationValue="${dest.value}" ` +
            `middleOffset1="${mid1.offset}" middleOffset2="${mid2.offset}" middleValue="${mid1.value}" ` +
            `originOffset="${origin.offset}" originValue="${origin.value}"/>`
        );
      }
      out.push(`<Rhythm ref="${beat.rhythmId}"/>`);
      out.push("<ConcertPitchStemOrientation>Undefined</ConcertPitchStemOrientation>");
      if (beat.noteIds.length > 0) {
        out.push(`<Notes>${beat.noteIds.join(" ")}</Notes>`);
      }

      const bProps = [];
      if (beat.brush) {
        bProps.push(
          `<Property name="Brush"><Direction>${beat.brush}</Direction></Property>`
        );
      }
      if (beat.pickStroke) {
        bProps.push(
          `<Property name="PickStroke"><Direction>${beat.pickStroke}</Direction></Property>`
        );
      }
      if (beat.slap) {
        bProps.push('<Property name="Slapped"><Enable/></Property>');
      }
      if (beat.pop) {
        bProps.push('<Property name="Popped"><Enable/></Property>');
      }
      if (beat.vibrato) {
        bProps.push(
          `<Property name="VibratoWTremBar"><Strength>${beat.vibrato}</Strength></Property>`
        );
      }
      out.push(`<Properties>${bProps.join("")}</Properties>`);
      out.push("</Beat>");
    }
    out.push("</Beats>");

    // <Notes>
    out.push("<Notes>");
    for (const note of noteModels) {
      out.push(`<Note id="${note.id}">`);
      out.push("<Properties>");
      out.push(renderPitchProperty("ConcertPitch", note.midi, note.isPercussion));
      out.push(renderPitchProperty("TransposedPitch", note.midi, note.isPercussion));
      out.push(`<Property name="String"><String>${note.gpifString}</String></Property>`);
      out.push(`<Property name="Fret"><Fret>${note.fret}</Fret></Property>`);
      out.push(`<Property name="Midi"><Number>${note.midi}</Number></Property>`);

      if (note.tapped) {
        out.push('<Property name="Tapped"><Enable/></Property>');
      }
      if (note.harmonic) {
        const hMap = {
          natural: "Natural",
          artificial: "Artificial",
          pinch: "Pinch",
          tap: "Tap",
          tapped: "Tap",
          semi: "Semi",
          feedback: "Feedback"
        };
        const hType = hMap[String(note.harmonic).toLowerCase()] || "Natural";
        out.push(`<Property name="HarmonicType"><HType>${hType}</HType></Property>`);
        if (Number.isFinite(Number(note.harmonicFret)) && Number(note.harmonicFret) !== 0) {
          out.push(
            `<Property name="HarmonicFret"><HFret>${Number(note.harmonicFret)}</HFret></Property>`
          );
        }
      }
      if (note.dead) {
        out.push('<Property name="Muted"><Enable/></Property>');
      }
      if (note.palmMute) {
        out.push('<Property name="PalmMuted"><Enable/></Property>');
      }
      if (note.bend) {
        const { origin, mid1, mid2, dest } = pickBendFourPoints(
          normalizeBendPoints(note.bend.points, note.bend.tone)
        );
        out.push('<Property name="Bended"><Enable/></Property>');
        out.push(
          `<Property name="BendDestinationOffset"><Float>${dest.offset}</Float></Property>`
        );
        out.push(
          `<Property name="BendDestinationValue"><Float>${dest.value}</Float></Property>`
        );
        out.push(
          `<Property name="BendMiddleOffset1"><Float>${mid1.offset}</Float></Property>`
        );
        out.push(
          `<Property name="BendMiddleOffset2"><Float>${mid2.offset}</Float></Property>`
        );
        out.push(
          `<Property name="BendMiddleValue"><Float>${mid1.value}</Float></Property>`
        );
        out.push(
          `<Property name="BendOriginOffset"><Float>${origin.offset}</Float></Property>`
        );
        out.push(
          `<Property name="BendOriginValue"><Float>${origin.value}</Float></Property>`
        );
      }
      if (note.hopoOrigin) {
        out.push('<Property name="HopoOrigin"><Enable/></Property>');
      }
      if (note.hopoDest) {
        out.push('<Property name="HopoDestination"><Enable/></Property>');
      }
      if (note.slideFlags > 0) {
        out.push(`<Property name="Slide"><Flags>${note.slideFlags}</Flags></Property>`);
      }
      out.push("</Properties>");

      if (note.ghost) {
        out.push("<AntiAccent>normal</AntiAccent>");
      }
      if (note.letRing) {
        out.push("<LetRing/>");
      }
      if (note.trill >= 0) {
        out.push(`<Trill>${note.trill}</Trill>`);
      }

      let accentFlags = 0;
      if (note.staccato) accentFlags |= 0x01;
      if (note.accentuated === 1) accentFlags |= 0x08;
      if (note.accentuated === 2) accentFlags |= 0x04;
      if (accentFlags > 0) {
        out.push(`<Accent>${accentFlags}</Accent>`);
      }

      if (note.tieOrigin || note.tieDest) {
        out.push(
          `<Tie origin="${note.tieOrigin ? "true" : "false"}" destination="${
            note.tieDest ? "true" : "false"
          }"/>`
        );
      }

      if (note.vibrato) {
        out.push(`<Vibrato>${note.vibrato}</Vibrato>`);
      }
      out.push(`<InstrumentArticulation>${note.articulationIdx}</InstrumentArticulation>`);
      out.push("</Note>");
    }
    out.push("</Notes>");

    // <Rhythms>
    out.push(`<Rhythms>${rhythmsXml.join("")}</Rhythms>`);

    out.push("</GPIF>");
    return {
      xml: out.join(""),
      trackInfos,
      measureCount: nMeasures
    };
  }

  function sanitizeFilename(artist, title) {
    const cleanPart = (s) =>
      String(s ?? "")
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
        .replace(/\s+/g, " ")
        .trim();
    const a = cleanPart(artist);
    const t = cleanPart(title);
    let base = "songsterr-tab";
    if (a && t) {
      base = `${a} - ${t}`;
    } else if (t) {
      base = t;
    } else if (a) {
      base = a;
    }
    if (base.length > 140) {
      base = base.slice(0, 140).trim();
    }
    return `${base}.gp`;
  }

  async function exportToGp(songData, playerState = {}, options = {}) {
    const { xml, trackInfos, measureCount } = buildGpifXml(songData, playerState);
    const entries = [
      { name: "VERSION", data: "7.0" },
      { name: "Content/", data: new Uint8Array(0) },
      { name: "Content/BinaryStylesheet", data: buildBinaryStylesheet() },
      { name: "Content/PartConfiguration", data: buildPartConfiguration(trackInfos) },
      { name: "Content/LayoutConfiguration", data: buildLayoutConfiguration(trackInfos) },
      { name: "Content/score.gpif", data: xml }
    ];
    const bytes = await buildZip(entries, options);
    const filename = sanitizeFilename(songData?.artist, songData?.title);
    return {
      bytes,
      filename,
      trackCount: trackInfos.length,
      measureCount
    };
  }

  function triggerGpDownload(bytes, filename) {
    const blob = new Blob([bytes], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename || "songsterr-tab.gp";
    link.className = "sh-download-link";
    link.style.display = "none";
    const host = document.body || document.documentElement;
    host.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }, 10000);
  }

  const GpExporter = {
    buildZip,
    buildGpifXml,
    buildBinaryStylesheet,
    buildPartConfiguration,
    buildLayoutConfiguration,
    sanitizeFilename,
    exportToGp,
    triggerGpDownload
  };

  ns.GpExporter = GpExporter;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = GpExporter;
  }
})();
