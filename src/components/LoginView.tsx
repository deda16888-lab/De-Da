import React from 'react';
import { FileSpreadsheet, LogIn, RefreshCw, ShieldAlert, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export const LoginView: React.FC = () => {
  const { firebaseUser, dbUser, loading, authError, signInWithGoogle, signOutUser, refreshProfile } =
    useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 text-center">
          <div className="w-10 h-10 border-2 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm text-slate-600">Checking recruiter session...</p>
        </div>
      </div>
    );
  }

  // Signed in with Google, but waiting for Admin HR approval
  if (firebaseUser && dbUser && !dbUser.authorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 text-amber-700 mb-4">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <h1 className="text-xl font-semibold text-slate-900">HR Access Approval Required</h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            You are signed in as <span className="font-medium text-slate-900">{dbUser.email}</span>,
            but your account has not been authorized to view or export candidate records yet.
          </p>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Ask your HR administrator to add your email in the <strong>Team Access</strong> panel,
            then click <strong>Check Access Again</strong>.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={refreshProfile}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-4 h-4" />
              Check Access Again
            </button>
            <button
              type="button"
              onClick={signOutUser}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Talenta KH</h1>
            <p className="text-xs text-slate-500">Recruiter CV Workspace</p>
          </div>
        </div>

        <h2 className="text-lg font-semibold text-slate-900 mb-2">Sign in to continue</h2>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          Authorized HR staff can upload English and Khmer CVs, verify extracted candidate profiles,
          and export multi-sheet Excel reports.
        </p>

        {authError && (
          <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {authError}
          </div>
        )}

        <button
          type="button"
          onClick={signInWithGoogle}
          className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogIn className="w-4 h-4" />
          Sign in with Google
        </button>
      </div>
    </div>
  );
};
