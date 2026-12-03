import { useEffect, useRef, useState } from 'react';
import FingerSlider from '../components/FingerSlider';
import { createSocket } from '../socket/socket';
import { loadToken } from '../socket/participantToken';
import { FINGER_LABELS, FINGER_ORDER, FingerName, HandState, ParticipantState, RecognitionState } from '../socket/types';

function TabletFinger({ finger, value, resetSerial }: { finger: FingerName; value: number; resetSerial: number })
{
  // Each finger keeps its own assigned role, while all five sliders share one touch surface.
  const connection = useRef<ReturnType<typeof createSocket> | null>(null);
  const [token] = useState(() => loadToken(`gesture-tablet-${finger}`));
  const [participant, setParticipant] = useState<ParticipantState | null>(null);
  const [error, setError] = useState('');
  useEffect(() =>
  {
    const controller = createSocket();
    connection.current = controller;
    controller.on('connect', () => controller.emit('participant:join', { token, finger }));
    controller.on('disconnect', () => { setParticipant(null); setError(''); });
    controller.on('participant:state', (next: ParticipantState) => { setParticipant(next); setError(''); });
    controller.on('participant:error', (event: { message?: string }) => setError(event.message || '연결할 수 없습니다.'));
    controller.connect();
    return () => {
      controller.removeAllListeners();
      controller.disconnect();
      connection.current = null;
    };
  }, [finger, token]);

  const assigned = participant?.status === 'assigned' && participant.finger === finger;
  const labelId = `tablet-finger-${finger}`;
  return (
    <section className="tablet-finger" aria-labelledby={labelId}>
      <h2 id={labelId}>{FINGER_LABELS[finger]}</h2>
      {assigned ? <FingerSlider key={resetSerial} value={value} labelledBy={labelId} onChange={next => {
        const controller = connection.current;
        if (controller?.connected) controller.emit('finger:update', { value: next });
      }} /> : (
        <div className="tablet-finger__unavailable" role="status">
          {error || (participant?.status === 'waiting' ? '조종 자리 대기 중' :
            participant?.status === 'released' ? '조종이 종료되었습니다' : '연결 중…')}
          {(error || participant?.status === 'released') && <button type="button"
            onClick={() => connection.current?.emit('participant:join', { token, finger })}>다시 연결</button>}
        </div>
      )}
    </section>
  );
}

type TabletControllersProps = {
  serverOnline: boolean;
  latestWord: string;
  recognition: RecognitionState;
  hand: HandState;
  resetSerial: number;
};

export default function TabletControllers({ serverOnline, latestWord, recognition, hand, resetSerial }: TabletControllersProps)
{
  const { slots, slotsNeeded, correcting } = recognition;
  return (
    <main className="tablet-controllers">
      <header className="tablet-controllers__header">
        <div className="tablet-controllers__brand">
          <span className="exhibition-mark tablet-controllers__mark">GeSTure<span className="exhibition-mark__dot">.</span></span>
          <div>
            <h1>손 조종기</h1>
            <p>드래그해서 손가락을 움직여 보세요.</p>
          </div>
        </div>
        <div className="tablet-controllers__word" aria-live="polite">
          <span>최근 단어</span><strong>{latestWord || '—'}</strong>
        </div>
      </header>
      <div className="tablet-progress" role="status">
        <span>{!serverOnline ? '작품에 다시 연결하는 중…' : correcting ? '움직임을 단어로 만드는 중…' : '모은 손 모양'}</span>
        <span className="tablet-progress__marks" aria-hidden="true">{Array.from({ length: slotsNeeded }, (_, i) =>
          <i key={i} className={correcting || i < slots.length ? 'filled' : ''} />)}</span>
        <span>{correcting ? slotsNeeded : slots.length} / {slotsNeeded}</span>
      </div>
      <div className="tablet-controllers__grid">
        {FINGER_ORDER.map(finger =>
          <TabletFinger key={finger} finger={finger} value={hand[finger]} resetSerial={resetSerial} />)}
      </div>
    </main>
  );
}
