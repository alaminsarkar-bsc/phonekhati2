import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Play, Square, Volume2, RotateCcw, Check, AlertTriangle } from 'lucide-react';
import { TestResult, TestStatus } from '../../types';

interface AudioLoopbackTestProps {
  currentResult: TestResult;
  onSave: (result: Omit<TestResult, 'id' | 'updatedAt'>) => void;
}

type LoopbackPhase = 'idle' | 'calibrating' | 'testing' | 'done' | 'error';

export function AudioLoopbackTest({ currentResult, onSave }: AudioLoopbackTestProps) {
  const [phase, setPhase] = useState<LoopbackPhase>('idle');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [detectedSnr, setDetectedSnr] = useState<number | null>(null);
  const [noiseFloorDb, setNoiseFloorDb] = useState<number | null>(null);
  const [peakFreqHz, setPeakFreqHz] = useState<number | null>(null);
  const [targetHitRatio, setTargetHitRatio] = useState<number | null>(null);
  const [distortionPct, setDistortionPct] = useState<number | null>(null);
  const [autoVerdict, setAutoVerdict] = useState<'pass' | 'warn' | 'fail' | null>(null);

  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceUrl, setVoiceUrl] = useState<string | null>(null);
  const [isPlayingTone, setIsPlayingTone] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const cleanup = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanup();
      if (voiceUrl) URL.revokeObjectURL(voiceUrl);
    };
  }, [cleanup, voiceUrl]);

  const drawSpectrum = (
    analyser: AnalyserNode,
    sampleRate: number,
    targetHz: number | null
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const freqData = new Uint8Array(analyser.frequencyBinCount);
    const timeData = new Uint8Array(analyser.fftSize);

    const render = () => {
      analyser.getByteFrequencyData(freqData);
      analyser.getByteTimeDomainData(timeData);

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Background calibration grid
      ctx.fillStyle = '#070C14';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(148,163,184,0.12)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 36) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // Target frequency vertical marker
      if (targetHz) {
        const nyquist = sampleRate / 2;
        const tx = Math.min(w - 2, (targetHz / nyquist) * w * 2.5);
        ctx.strokeStyle = 'rgba(245,158,11,0.55)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(tx, 0);
        ctx.lineTo(tx, h);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // FFT spectrum bars (focus 0 - 40% of Nyquist where phone speaker tones live)
      const bars = Math.floor(freqData.length * 0.4);
      const barW = Math.max(2, w / bars);
      for (let i = 0; i < bars; i++) {
        const val = freqData[i] / 255;
        const bh = val * (h - 24);
        ctx.fillStyle = val > 0.55 ? '#22d3ee' : 'rgba(6,182,212,0.55)';
        ctx.fillRect(i * barW, h - bh, Math.max(1, barW - 1), bh);
      }

      // Live oscilloscope trace overlay
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const slice = w / timeData.length;
      for (let i = 0; i < timeData.length; i++) {
        const v = timeData[i] / 128;
        const y = (v * h) / 2;
        if (i === 0) ctx.moveTo(0, y);
        else ctx.lineTo(i * slice, y);
      }
      ctx.stroke();

      rafRef.current = requestAnimationFrame(render);
    };

    render();
  };

  const runAutoLoopback = async () => {
    cleanup();
    setErrorMsg('');
    setAutoVerdict(null);
    setDetectedSnr(null);
    setPeakFreqHz(null);
    setTargetHitRatio(null);
    setDistortionPct(null);
    setPhase('calibrating');

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const ctx = new AudioCtx();
      await ctx.resume();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.2;
      source.connect(analyser);

      const TARGET_HZ = 1480;
      const binSizeHz = ctx.sampleRate / analyser.fftSize;
      const targetBin = Math.round(TARGET_HZ / binSizeHz);
      const harmonic2Bin = Math.round((TARGET_HZ * 2) / binSizeHz);
      const freqBins = new Uint8Array(analyser.frequencyBinCount);

      drawSpectrum(analyser, ctx.sampleRate, TARGET_HZ);

      // Step 1: 700ms silent noise floor calibration
      const noiseSamples: number[] = [];
      const calStart = performance.now();
      await new Promise<void>((resolve) => {
        const id = window.setInterval(() => {
          analyser.getByteFrequencyData(freqBins);
          const avg =
            (freqBins[Math.max(0, targetBin - 1)] +
              freqBins[targetBin] +
              freqBins[Math.min(freqBins.length - 1, targetBin + 1)]) /
            3;
          noiseSamples.push(avg);
          if (performance.now() - calStart >= 700) {
            window.clearInterval(id);
            resolve();
          }
        }, 50);
      });
      const avgNoise =
        noiseSamples.reduce((a, b) => a + b, 0) / Math.max(1, noiseSamples.length);
      const noiseDb = Math.round(20 * Math.log10(Math.max(avgNoise, 1) / 255));
      setNoiseFloorDb(noiseDb);

      // Step 2: Emit calibrated 1480 Hz tone for 1.8s and listen simultaneously
      setPhase('testing');
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = TARGET_HZ;
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.55, ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();

      let hits = 0;
      let totalFrames = 0;
      let maxTargetAmp = 0;
      let maxHarmonicAmp = 0;
      let bestPeakHz = TARGET_HZ;

      const testStart = performance.now();
      await new Promise<void>((resolve) => {
        const id = window.setInterval(() => {
          analyser.getByteFrequencyData(freqBins);
          let localPeak = 0;
          let localIdx = targetBin;
          for (let b = Math.max(1, targetBin - 4); b <= targetBin + 4; b++) {
            if (freqBins[b] > localPeak) {
              localPeak = freqBins[b];
              localIdx = b;
            }
          }
          const h2 = Math.max(
            freqBins[harmonic2Bin - 1] || 0,
            freqBins[harmonic2Bin] || 0,
            freqBins[harmonic2Bin + 1] || 0
          );

          totalFrames += 1;
          if (localPeak > maxTargetAmp) {
            maxTargetAmp = localPeak;
            bestPeakHz = Math.round(localIdx * binSizeHz);
          }
          if (h2 > maxHarmonicAmp) maxHarmonicAmp = h2;
          if (localPeak > Math.max(avgNoise + 24, 38)) {
            hits += 1;
          }

          if (performance.now() - testStart >= 1800) {
            window.clearInterval(id);
            resolve();
          }
        }, 45);
      });

      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
      osc.stop(ctx.currentTime + 0.08);

      const snrDb = Math.max(
        0,
        Math.round(20 * Math.log10(Math.max(maxTargetAmp, 1) / Math.max(avgNoise, 2)))
      );
      const hitPct = Math.round((hits / Math.max(1, totalFrames)) * 100);
      const thdEst = Math.min(100, Math.round((maxHarmonicAmp / Math.max(maxTargetAmp, 1)) * 100));

      setDetectedSnr(snrDb);
      setPeakFreqHz(bestPeakHz);
      setTargetHitRatio(hitPct);
      setDistortionPct(thdEst);

      let verdict: 'pass' | 'warn' | 'fail' = 'fail';
      let score = 35;
      let status = TestStatus.FAIL;
      let summary = `লুপব্যাক সিগন্যাল দুর্বল (SNR ${snrDb} dB, ম্যাচ ${hitPct}%) — ভলিউম বাড়িয়ে বা শান্ত ঘরে পুনরায় চেষ্টা করুন`;

      if (hitPct >= 65 && snrDb >= 10 && thdEst < 55) {
        verdict = 'pass';
        score = 96;
        status = TestStatus.PASS;
        summary = `ফোন নিজেই ১৪৮০ Hz সিগন্যাল শনাক্ত করেছে (SNR +${snrDb} dB, ডিস্টর্শন ${thdEst}%)`;
      } else if (hitPct >= 30 || snrDb >= 6) {
        verdict = 'warn';
        score = 72;
        status = TestStatus.WARN;
        summary = `সিগন্যাল ধরা পড়েছে কিন্তু পরিষ্কার নয় (SNR +${snrDb} dB, ডিস্টর্শন ${thdEst}%) — মানুষ শুনে নিশ্চিত করুন`;
      }

      setAutoVerdict(verdict);
      setPhase('done');
      cleanup();

      onSave({
        status,
        score,
        mode: 'hybrid',
        summary,
        metrics: {
          'পিক ফ্রিকোয়েন্সি': `${bestPeakHz} Hz`,
          'SNR গেইন': `+${snrDb} dB`,
          'ম্যাচ রেট': `${hitPct}%`,
          'ডিস্টর্শন অনুমান': `${thdEst}%`,
        },
      });
    } catch (err) {
      cleanup();
      setPhase('error');
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError') {
        setErrorMsg('মাইক্রোফোন অনুমতি দেওয়া হয়নি। ব্রাউজার সেটিংস থেকে মাইক অনুমতি দিন।');
      } else {
        setErrorMsg('এই ডিভাইস বা ব্রাউজারে অডিও লুপব্যাক চালু করা যায়নি। নিচের ম্যানুয়াল টেস্ট ব্যবহার করুন।');
      }
    }
  };

  const playEarpieceSweep = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 1.2);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 1.4);
      setIsPlayingTone(true);
      setTimeout(() => {
        setIsPlayingTone(false);
        ctx.close().catch(() => {});
      }, 1450);
    } catch {
      setErrorMsg('সাউন্ড প্লে করতে সমস্যা হয়েছে।');
    }
  };

  const toggleVoiceRecord = async () => {
    if (isRecordingVoice && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingVoice(false);
      return;
    }
    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: 'audio/webm' });
        if (voiceUrl) URL.revokeObjectURL(voiceUrl);
        setVoiceUrl(URL.createObjectURL(blob));
      };
      mr.start();
      setIsRecordingVoice(true);
      setTimeout(() => {
        if (mr.state === 'recording') {
          mr.stop();
          setIsRecordingVoice(false);
        }
      }, 4500);
    } catch {
      setErrorMsg('ভয়েস রেকর্ড করতে মাইক্রোফোন অনুমতি প্রয়োজন।');
    }
  };

  return (
    <div className="space-y-5">
      <div className="text-sm text-slate-300 leading-relaxed">
        স্পিকার থেকে <span className="font-mono text-cyan-300">1480 Hz</span> ক্যালিব্রেটেড টোন বাজিয়ে একই সময়ে মাইক্রোফোন দিয়ে শুনে <strong className="font-semibold text-slate-100">ফোন নিজেই FFT ফ্রিকোয়েন্সি বিশ্লেষণ</strong> করবে। হেডফোন খুলে ফোনের ভলিউম ৭০% রাখুন।
      </div>

      {/* Oscilloscope + FFT Live Canvas */}
      <div className="rounded-xl border border-slate-800 bg-[#070C14] overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800/80 text-[11px] font-mono text-slate-400">
          <span>
            {phase === 'calibrating'
              ? 'CALIBRATING NOISE FLOOR...'
              : phase === 'testing'
              ? 'EMITTING 1480 Hz & ANALYZING...'
              : phase === 'done'
              ? 'ANALYSIS COMPLETE'
              : 'SPECTRUM ANALYZER STANDBY'}
          </span>
          <span className="tabular-nums">
            {noiseFloorDb !== null ? `FLOOR ${noiseFloorDb} dB` : 'READY'}
          </span>
        </div>
        <canvas
          ref={canvasRef}
          width={640}
          height={180}
          className="w-full h-[160px] sm:h-[180px] block"
        />
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-sm text-rose-200">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Primary Auto Test Action */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={runAutoLoopback}
          disabled={phase === 'calibrating' || phase === 'testing'}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
        >
          {phase === 'calibrating' || phase === 'testing' ? (
            <RotateCcw className="w-4 h-4 animate-spin" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
          {phase === 'calibrating'
            ? 'নয়েজ মাপছে...'
            : phase === 'testing'
            ? 'শব্দ বিশ্লেষণ চলছে...'
            : 'অটো লুপব্যাক টেস্ট চালান'}
        </button>

        <button
          type="button"
          onClick={playEarpieceSweep}
          disabled={isPlayingTone}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-slate-700 hover:border-cyan-500/50 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Play className="w-4 h-4" />
          {isPlayingTone ? 'সুইপ চলছে...' : 'স্পিকার সুইপ শুনুন'}
        </button>

        <button
          type="button"
          onClick={toggleVoiceRecord}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-slate-700 hover:border-cyan-500/50 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
        >
          {isRecordingVoice ? (
            <Square className="w-4 h-4 text-rose-400" />
          ) : (
            <Mic className="w-4 h-4" />
          )}
          {isRecordingVoice ? 'রেকর্ড থামান' : 'মাইক রেকর্ড টেস্ট'}
        </button>
      </div>

      {voiceUrl && (
        <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-3">
          <span className="text-xs text-slate-300 shrink-0">আপনার রেকর্ড করা অডিও:</span>
          <audio src={voiceUrl} controls className="w-full h-9" />
        </div>
      )}

      {/* Telemetry Results Readout */}
      {(detectedSnr !== null || currentResult.metrics) && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="rounded-lg border border-slate-800 bg-[#0A1018] p-3">
            <div className="text-[11px] text-slate-400">পিক ফ্রিকোয়েন্সি</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-slate-100 mt-0.5">
              {peakFreqHz !== null
                ? `${peakFreqHz} Hz`
                : currentResult.metrics?.['পিক ফ্রিকোয়েন্সি'] || '—'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0A1018] p-3">
            <div className="text-[11px] text-slate-400">SNR সিগন্যাল</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-cyan-300 mt-0.5">
              {detectedSnr !== null
                ? `+${detectedSnr} dB`
                : currentResult.metrics?.['SNR গেইন'] || '—'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0A1018] p-3">
            <div className="text-[11px] text-slate-400">ফ্রিকোয়েন্সি ম্যাচ</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-emerald-300 mt-0.5">
              {targetHitRatio !== null
                ? `${targetHitRatio}%`
                : currentResult.metrics?.['ম্যাচ রেট'] || '—'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#0A1018] p-3">
            <div className="text-[11px] text-slate-400">ডিস্টর্শন (THD)</div>
            <div className="font-mono tabular-nums text-lg font-semibold text-amber-300 mt-0.5">
              {distortionPct !== null
                ? `${distortionPct}%`
                : currentResult.metrics?.['ডিস্টর্শন অনুমান'] || '—'}
            </div>
          </div>
        </div>
      )}

      {/* Human Confirmation Layer */}
      <div className="border-t border-slate-800/80 pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="text-xs text-slate-400">
          {autoVerdict
            ? 'অটো টেস্ট সম্পন্ন। ইয়ারপিস বা সূক্ষ্ম ঘরঘর আওয়াজের জন্য নিজে শুনে নিশ্চিত করতে পারেন:'
            : 'অটো টেস্টে সমস্যা হলে বা ইয়ারপিস পরীক্ষা শেষে নিচের যেকোনো একটি নির্বাচন করুন:'}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              onSave({
                status: TestStatus.PASS,
                score: 100,
                mode: 'hybrid',
                summary:
                  autoVerdict === 'pass'
                    ? 'অটো লুপব্যাক + ব্যবহারকারী উভয়েই পরিষ্কার শব্দ নিশ্চিত করেছেন'
                    : 'ব্যবহারকারী শুনে স্পিকার ও মাইক ভালো নিশ্চিত করেছেন',
                metrics: currentResult.metrics,
              })
            }
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-2 text-xs font-medium text-emerald-300 cursor-pointer whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" />
            শব্দ পরিষ্কার (পাস)
          </button>
          <button
            type="button"
            onClick={() =>
              onSave({
                status: TestStatus.FAIL,
                score: 25,
                mode: 'hybrid',
                summary: 'স্পিকার ফাটা বা মাইকে সমস্যা পাওয়া গেছে',
                metrics: currentResult.metrics,
              })
            }
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-medium text-rose-300 cursor-pointer whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            সমস্যা আছে
          </button>
        </div>
      </div>
    </div>
  );
}
