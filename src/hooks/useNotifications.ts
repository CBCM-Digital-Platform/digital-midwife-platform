"use client";

import { useState, useEffect, useCallback } from "react";
import type { AppNotification } from "@/types/notification";
import {
  clearMentorActionsNotificationCache,
  getNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  deleteNotification as apiDeleteNotification,
} from "@/services/notifications.service";

export function useNotifications(userRole?: string, initialData?: AppNotification[]) {
  const [notifications, setNotifications] = useState<AppNotification[]>(initialData || []);
  const [isLoading, setIsLoading] = useState(!initialData || initialData.length === 0);

  const fetchNotifications = useCallback(async (forceFresh = false) => {
    if (forceFresh) {
      clearMentorActionsNotificationCache();
    }
    try {
      const data = await getNotifications(userRole);
      setNotifications(data);
    } catch (err) {
      console.warn("Failed to fetch notifications:", err);
    } finally {
      setIsLoading(false);
    }
  }, [userRole]);

  useEffect(() => {
    void fetchNotifications(false);

    const handleRefreshEvent = () => {
      void fetchNotifications(true);
    };
    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        void fetchNotifications(true);
      }
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchNotifications(true);
      }
    }, 60_000);

    window.addEventListener("notifications:refresh", handleRefreshEvent);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("notifications:refresh", handleRefreshEvent);
      window.removeEventListener("focus", handleFocus);
    };
  }, [fetchNotifications]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markAsRead = async (id: string) => {
    // Optimistic UI update
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    await markNotificationAsRead(id);
  };

  const markAllAsRead = async () => {
    // Optimistic UI update
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await markAllNotificationsAsRead(userRole);
  };

  const deleteNotification = async (id: string) => {
    // Optimistic UI update
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await apiDeleteNotification(id);
  };

  const refresh = useCallback(async () => {
    await fetchNotifications(true);
  }, [fetchNotifications]);

  return {
    notifications,
    unreadCount,
    isLoading,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refresh,
  };
}
