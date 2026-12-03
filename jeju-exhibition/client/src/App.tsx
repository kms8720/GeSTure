import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import VirtualHand from './components/VirtualHand';
import Controller from './pages/Controller';
import TabletControllers from './pages/TabletControllers';
import Exhibition from './pages/Exhibition';
import ConnectionCheck from './pages/ConnectionCheck';
import HandDisplay from './pages/HandDisplay';
import JoinQr from './pages/JoinQr';
import Monitor from './pages/Monitor';
import WordDisplay from './pages/WordDisplay';
import WordCloudDisplay from './pages/WordCloudDisplay';
import { socket } from './socket/socket';
import { EMPTY_WORD_CLOUD, WordCloudState } from '../../shared/wordCloud';
import {
  ControllerState,
  HandState,
  INITIAL_CONTROLLER_STATE,
  INITIAL_HAND_STATE,
  INITIAL_PARTICIPATION_SUMMARY,
  INITIAL_RECOGNITION_STATE,
  ParticipationSummary,
  PoseClass,
  RecognitionState
} from './socket/types';

export default function App()
{
  const [handState, setHandState] = useState<HandState>(INITIAL_HAND_STATE);
  const [resetSerial, setResetSerial] = useState(0);
  const [controllerState, setControllerState] = useState<ControllerState>(INITIAL_CONTROLLER_STATE);
  const [participationSummary, setParticipationSummary] = useState<ParticipationSummary>(INITIAL_PARTICIPATION_SUMMARY);
  const [recognitionState, setRecognitionState] = useState<RecognitionState>(INITIAL_RECOGNITION_STATE);
  const [poseClasses, setPoseClasses] = useState<PoseClass[]>([]);
  const [serverOnline, setServerOnline] = useState(socket.connected);
  const [wordCloud, setWordCloud] = useState<WordCloudState>(EMPTY_WORD_CLOUD);

  useEffect(() =>
  {
    const onHandReset = () => setResetSerial(value => value + 1);
    const onConnect = () => setServerOnline(true);
    const onDisconnect = () => setServerOnline(false);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('hand:state', setHandState);
    socket.on('hand:reset', onHandReset);
    socket.on('controller:state', setControllerState);
    socket.on('participation:summary', setParticipationSummary);
    socket.on('recognition:state', setRecognitionState);
    socket.on('word-cloud:state', setWordCloud);
    socket.on('pose:classes', setPoseClasses);
    setServerOnline(socket.connected);

    if (!socket.connected)
    {
      socket.connect();
    }

    return () =>
    {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('hand:state', setHandState);
      socket.off('hand:reset', onHandReset);
      socket.off('controller:state', setControllerState);
      socket.off('participation:summary', setParticipationSummary);
      socket.off('recognition:state', setRecognitionState);
      socket.off('word-cloud:state', setWordCloud);
      socket.off('pose:classes', setPoseClasses);
    };
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/controllers" element={<TabletControllers serverOnline={serverOnline} latestWord={wordCloud.latestWord} recognition={recognitionState} hand={handState} resetSerial={resetSerial} />} />
        <Route path="/" element={<Navigate to="/exhibition" replace />} />
        <Route path="/exhibition" element={<Exhibition serverOnline={serverOnline} recognitionState={recognitionState} wordCloudState={wordCloud} />} />
        <Route path="/display/latest-word" element={<WordDisplay recognitionState={recognitionState} serverOnline={serverOnline} />} />
        <Route path="/projector" element={
          <div className="projector">
            <section className="projector__hand" aria-label="손 조각">
              <VirtualHand handState={handState} orientation={recognitionState.current.orientation} />
              <span className="exhibition-mark projector__mark">GeSTure<span className="exhibition-mark__dot">.</span></span>
            </section>
            <WordCloudDisplay wordCloud={wordCloud} serverOnline={serverOnline} projected />
          </div>
        } />
        <Route path="/display/projector" element={<Navigate to="/projector" replace />} />
        <Route
          path="/display/hand"
          element={
            <HandDisplay
              handState={handState}
              recognitionState={recognitionState}
              latestSavedWord={wordCloud.latestWord}
              serverOnline={serverOnline}
            />
          }
        />
        <Route
          path="/display/word"
          element={<WordCloudDisplay wordCloud={wordCloud} serverOnline={serverOnline} />}
        />
        <Route path="/display" element={<Navigate to="/display/hand" replace />} />
        <Route path="/join" element={<Controller handState={handState} serverOnline={serverOnline} resetSerial={resetSerial} />} />
        <Route path="/check" element={<ConnectionCheck serverOnline={serverOnline} />} />
        <Route
          path="/join/qr"
          element={<JoinQr serverOnline={serverOnline} controllerState={controllerState} />}
        />
        <Route path="/control/:finger" element={<Controller handState={handState} serverOnline={serverOnline} resetSerial={resetSerial} />} />
        <Route
          path="/monitor"
          element={
            <Monitor
              handState={handState}
              controllerState={controllerState}
              participationSummary={participationSummary}
              recognitionState={recognitionState}
              poseClasses={poseClasses}
              serverOnline={serverOnline}
              wordCloud={wordCloud}
            />
          }
        />
        <Route path="*" element={<Navigate to="/display" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
