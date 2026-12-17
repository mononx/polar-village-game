import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isLiveSyncConfigured } from '../lib/firebaseConfig';
import { subscribeStaffCloudAuth, type LiveAuthUser } from '../lib/liveSync';
import { isGmSessionUnlocked, subscribeRoleModeChange } from '../lib/roleSession';
import {
  EMPTY_SITE_COPY_PUBLIC,
  EMPTY_SITE_COPY_STAFF,
  canUserEditSiteCopy,
  resolveSiteText,
  subscribeSiteCopyPublic,
  subscribeSiteCopyStaff,
  type SiteCopyPublicState,
  type SiteCopyStaffState,
} from '../lib/siteCopy';

export type StudioTabId = 'texts' | 'missions' | 'csv';

interface SiteCopyContextValue {
  publicState: SiteCopyPublicState;
  staffState: SiteCopyStaffState;
  authUser: LiveAuthUser | null;
  canEdit: boolean;
  editMode: boolean;
  setEditMode: (enabled: boolean) => void;
  toggleEditMode: () => void;
  editingKey: string | null;
  openKeyEditor: (key: string) => void;
  closeKeyEditor: () => void;
  studioOpen: boolean;
  studioTab: StudioTabId;
  studioMissionSlug: string | null;
  openStudio: (tab?: StudioTabId, missionSlug?: string | null) => void;
  closeStudio: () => void;
  toastMsg: string;
  showCopyToast: (msg: string) => void;
  getText: (key: string, fallback: string) => string;
}

const DEFAULT_CONTEXT: SiteCopyContextValue = {
  publicState: EMPTY_SITE_COPY_PUBLIC,
  staffState: EMPTY_SITE_COPY_STAFF,
  authUser: null,
  canEdit: false,
  editMode: false,
  setEditMode: () => {},
  toggleEditMode: () => {},
  editingKey: null,
  openKeyEditor: () => {},
  closeKeyEditor: () => {},
  studioOpen: false,
  studioTab: 'texts',
  studioMissionSlug: null,
  openStudio: () => {},
  closeStudio: () => {},
  toastMsg: '',
  showCopyToast: () => {},
  getText: (_key, fallback) => fallback,
};

const SiteCopyContext = createContext<SiteCopyContextValue>(DEFAULT_CONTEXT);

export const SiteCopyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const syncConfigured = useMemo(() => isLiveSyncConfigured(), []);
  const [publicState, setPublicState] = useState<SiteCopyPublicState>(EMPTY_SITE_COPY_PUBLIC);
  const [staffState, setStaffState] = useState<SiteCopyStaffState>(EMPTY_SITE_COPY_STAFF);
  const [authUser, setAuthUser] = useState<LiveAuthUser | null>(null);
  const [localGmUnlocked, setLocalGmUnlocked] = useState<boolean>(() => isGmSessionUnlocked());

  const [editMode, setEditModeState] = useState<boolean>(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [studioOpen, setStudioOpen] = useState<boolean>(false);
  const [studioTab, setStudioTab] = useState<StudioTabId>('texts');
  const [studioMissionSlug, setStudioMissionSlug] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string>('');

  useEffect(() => {
    const unsubPublic = subscribeSiteCopyPublic({
      onData: setPublicState,
    });
    const unsubStaff = subscribeSiteCopyStaff({
      onData: setStaffState,
    });
    const unsubAuth = subscribeStaffCloudAuth((user) => {
      setAuthUser(user);
    });
    const unsubRole = subscribeRoleModeChange(() => {
      setLocalGmUnlocked(isGmSessionUnlocked());
    });
    return () => {
      unsubPublic();
      unsubStaff();
      unsubAuth();
      unsubRole();
    };
  }, []);

  const canEdit = useMemo(() => {
    if (!syncConfigured) {
      return localGmUnlocked;
    }
    return canUserEditSiteCopy(authUser);
  }, [syncConfigured, localGmUnlocked, authUser]);

  useEffect(() => {
    if (!canEdit) {
      setEditModeState(false);
      setEditingKey(null);
      setStudioOpen(false);
    }
  }, [canEdit]);

  useEffect(() => {
    if (!toastMsg) return;
    const id = window.setTimeout(() => setToastMsg(''), 3000);
    return () => window.clearTimeout(id);
  }, [toastMsg]);

  const setEditMode = useCallback(
    (enabled: boolean) => {
      if (!canEdit) {
        setEditModeState(false);
        return;
      }
      setEditModeState(enabled);
      if (!enabled) {
        setEditingKey(null);
      }
    },
    [canEdit],
  );

  const toggleEditMode = useCallback(() => {
    setEditModeState((prev) => {
      if (!canEdit) return false;
      const next = !prev;
      if (!next) setEditingKey(null);
      return next;
    });
  }, [canEdit]);

  const openKeyEditor = useCallback(
    (key: string) => {
      if (!canEdit) return;
      setEditingKey(key);
    },
    [canEdit],
  );

  const closeKeyEditor = useCallback(() => {
    setEditingKey(null);
  }, []);

  const openStudio = useCallback(
    (tab: StudioTabId = 'texts', missionSlug: string | null = null) => {
      if (!canEdit) return;
      setStudioTab(tab);
      setStudioMissionSlug(missionSlug);
      setStudioOpen(true);
    },
    [canEdit],
  );

  const closeStudio = useCallback(() => {
    setStudioOpen(false);
  }, []);

  const showCopyToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  const getText = useCallback(
    (key: string, fallback: string) => resolveSiteText(publicState, key, fallback),
    [publicState],
  );

  const value = useMemo<SiteCopyContextValue>(
    () => ({
      publicState,
      staffState,
      authUser,
      canEdit,
      editMode,
      setEditMode,
      toggleEditMode,
      editingKey,
      openKeyEditor,
      closeKeyEditor,
      studioOpen,
      studioTab,
      studioMissionSlug,
      openStudio,
      closeStudio,
      toastMsg,
      showCopyToast,
      getText,
    }),
    [
      publicState,
      staffState,
      authUser,
      canEdit,
      editMode,
      setEditMode,
      toggleEditMode,
      editingKey,
      openKeyEditor,
      closeKeyEditor,
      studioOpen,
      studioTab,
      studioMissionSlug,
      openStudio,
      closeStudio,
      toastMsg,
      showCopyToast,
      getText,
    ],
  );

  return <SiteCopyContext.Provider value={value}>{children}</SiteCopyContext.Provider>;
};

export function useSiteCopy(): SiteCopyContextValue {
  return useContext(SiteCopyContext);
}
