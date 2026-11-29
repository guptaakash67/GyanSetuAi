import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from './components/ProtectedRoute'

import Home from './pages/Home'
import WisdomGuide from './pages/WisdomGuide'
import SignIn from "./pages/SignIn"
import SignUp from "./pages/SignUp"
import ScriptureChat from './pages/ScriptureChat'  // ← ADD THIS

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<ProtectedRoute><Navigate to="/chat/hindu" replace /></ProtectedRoute>} />
          <Route path="/welcome" element={<Home />} />
          <Route path="/library" element={<Navigate to="/chat/hindu" replace />} />
          <Route path="/library/:slug" element={<Navigate to="/chat/hindu" replace />} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/sign-up" element={<SignUp />} />

          {/* Protected routes */}
          <Route path="/wisdom-guide" element={<ProtectedRoute><WisdomGuide /></ProtectedRoute>} />
          <Route path="/journey" element={<Navigate to="/chat/hindu" replace />} />
          <Route path="/chat" element={<ProtectedRoute><Navigate to="/chat/hindu" replace /></ProtectedRoute>} />
          <Route path="/chat/:tradition" element={<ProtectedRoute><ScriptureChat /></ProtectedRoute>} />
          <Route path="/chat/:tradition/:textId" element={<ProtectedRoute><ScriptureChat /></ProtectedRoute>} />  {/* ← ADD THIS */}
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App