"use client"

import { useState, useEffect, useRef } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Bell, BellOff, Volume2, Settings, AlertTriangle, CheckCircle } from "lucide-react"
import { toast } from "sonner"
import type { AnomalyAlert } from "@/lib/type"

interface AlertSettings {
  browserNotifications: boolean
  soundAlerts: boolean
  highSeverityOnly: boolean
  alertFrequency: number // in seconds
  soundVolume: number
}

interface AlertSystemProps {
  onNewAnomalies: (anomalies: AnomalyAlert[]) => void
}

export function AlertSystem({ onNewAnomalies }: AlertSystemProps) {
  const [settings, setSettings] = useState<AlertSettings>({
    browserNotifications: true,
    soundAlerts: true,
    highSeverityOnly: false,
    alertFrequency: 30,
    soundVolume: 0.5,
  })
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>("default")
  const [lastCheckTime, setLastCheckTime] = useState<Date>(new Date())
  const [alertsEnabled, setAlertsEnabled] = useState(true)
  const [recentAlerts, setRecentAlerts] = useState<AnomalyAlert[]>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    // Initialize audio
    audioRef.current = new Audio("/api/alert-sound") // We'll create this endpoint
    audioRef.current.volume = settings.soundVolume

    // Request notification permission
    if ("Notification" in window) {
      setNotificationPermission(Notification.permission)
      if (Notification.permission === "default") {
        Notification.requestPermission().then((permission) => {
          setNotificationPermission(permission)
        })
      }
    }

    // Load settings from localStorage
    const savedSettings = localStorage.getItem("alertSettings")
    if (savedSettings) {
      setSettings(JSON.parse(savedSettings))
    }

    // Start alert monitoring
    startAlertMonitoring()

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
    }
  }, [])

  useEffect(() => {
    // Save settings to localStorage
    localStorage.setItem("alertSettings", JSON.stringify(settings))

    // Update audio volume
    if (audioRef.current) {
      audioRef.current.volume = settings.soundVolume
    }

    // Restart monitoring with new frequency
    if (alertsEnabled) {
      startAlertMonitoring()
    }
  }, [settings, alertsEnabled])

  const startAlertMonitoring = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
    }

    if (!alertsEnabled) return

    intervalRef.current = setInterval(checkForNewAnomalies, settings.alertFrequency * 1000)
  }

  const checkForNewAnomalies = async () => {
    try {
      const response = await fetch(`/api/anomalies?status=new&limit=50`)
      const anomalies: AnomalyAlert[] = await response.json()

      // Filter anomalies that are newer than last check
      const newAnomalies = anomalies.filter(
        (anomaly) => new Date(anomaly.detected_at) > lastCheckTime && anomaly.status === "new",
      )

      if (newAnomalies.length > 0) {
        // Filter by severity if enabled
        const filteredAnomalies = settings.highSeverityOnly
          ? newAnomalies.filter((a) => a.severity === "high")
          : newAnomalies

        if (filteredAnomalies.length > 0) {
          handleNewAnomalies(filteredAnomalies)
          setRecentAlerts((prev) => [...filteredAnomalies, ...prev].slice(0, 10)) // Keep last 10
        }

        onNewAnomalies(newAnomalies)
      }

      setLastCheckTime(new Date())
    } catch (error) {
      console.error("Error checking for new anomalies:", error)
    }
  }

  const handleNewAnomalies = (anomalies: AnomalyAlert[]) => {
    anomalies.forEach((anomaly) => {
      if (anomaly.severity === "high") {
        toast.error("New High Severity Anomaly!", {
          description: `Patient #${anomaly.patient_id} - ${anomaly.model_name || `Model ${anomaly.model_id}`}`,
        })
      } else {
        toast.warning("New Anomaly Detected!", {
          description: `Patient #${anomaly.patient_id} - ${anomaly.model_name || `Model ${anomaly.model_id}`} (${anomaly.severity} severity)`,
        })
      }

      // Browser notification
      if (settings.browserNotifications && notificationPermission === "granted") {
        showBrowserNotification(anomaly)
      }

      // Sound alert
      if (settings.soundAlerts && audioRef.current) {
        playAlertSound(anomaly.severity)
      }
    })
  }

  const showBrowserNotification = (anomaly: AnomalyAlert) => {
    const notification = new Notification("AI Health Monitor - New Anomaly", {
      body: `Patient #${anomaly.patient_id}: ${anomaly.severity} severity anomaly detected by ${anomaly.model_name || `Model ${anomaly.model_id}`}`,
      icon: "/favicon.ico",
      tag: `anomaly-${anomaly.alert_id}`,
      requireInteraction: anomaly.severity === "high",
    })

    notification.onclick = () => {
      window.focus()
      notification.close()
    }

    // Auto-close after 10 seconds for non-critical alerts
    if (anomaly.severity !== "high") {
      setTimeout(() => notification.close(), 10000)
    }
  }

  const playAlertSound = (severity: string) => {
    if (!audioRef.current) return

    // Different sound patterns for different severities
    const playCount = severity === "high" ? 3 : severity === "medium" ? 2 : 1

    let count = 0
    const playNext = () => {
      if (count < playCount && audioRef.current) {
        audioRef.current.currentTime = 0
        audioRef.current.play().catch(console.error)
        count++
        if (count < playCount) {
          setTimeout(playNext, 500) // 500ms between beeps
        }
      }
    }

    playNext()
  }

  const requestNotificationPermission = async () => {
    if ("Notification" in window) {
      const permission = await Notification.requestPermission()
      setNotificationPermission(permission)
    }
  }

  const testAlert = () => {
    const testAnomaly: AnomalyAlert = {
      alert_id: 999,
      patient_id: 123,
      model_id: 1,
      model_name: "Test Model",
      anomaly_score: 0.95,
      threshold: 0.8,
      severity: "high",
      status: "new",
      detected_at: new Date().toISOString(),
    }

    handleNewAnomalies([testAnomaly])
  }

  const toggleAlerts = () => {
    setAlertsEnabled(!alertsEnabled)
    if (!alertsEnabled) {
      startAlertMonitoring()
    } else if (intervalRef.current) {
      clearInterval(intervalRef.current)
    }
  }

  return (
    <div className="flex items-center gap-2">
      {/* Alert Status Indicator */}
      <div className="flex items-center gap-2">
        <div className={`w-2 h-2 rounded-full ${alertsEnabled ? "bg-green-500 animate-pulse" : "bg-gray-400"}`} />
        <span className="text-xs text-muted-foreground">
          {alertsEnabled ? `Monitoring (${settings.alertFrequency}s)` : "Alerts Disabled"}
        </span>
      </div>

      {/* Recent Alerts Indicator */}
      {recentAlerts.length > 0 && (
        <Badge variant="destructive" className="animate-pulse">
          {recentAlerts.length} new
        </Badge>
      )}

      {/* Alert Toggle */}
      <Button size="sm" variant="outline" onClick={toggleAlerts}>
        {alertsEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
      </Button>

      {/* Settings Dialog */}
      <Dialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline">
            <Settings className="h-4 w-4" />
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Alert Settings</DialogTitle>
            <DialogDescription>Configure how you want to receive anomaly alerts</DialogDescription>
          </DialogHeader>

          <div className="space-y-6">
            {/* Browser Notifications */}
            <div className="space-y-4">
              <h4 className="font-medium">Browser Notifications</h4>
              <div className="flex items-center justify-between">
                <Label htmlFor="browser-notifications">Enable browser notifications</Label>
                <Switch
                  id="browser-notifications"
                  checked={settings.browserNotifications}
                  onCheckedChange={(checked) => setSettings({ ...settings, browserNotifications: checked })}
                />
              </div>

              {notificationPermission !== "granted" && (
                <Alert>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>
                    Browser notifications are blocked.
                    <Button variant="link" className="p-0 h-auto" onClick={requestNotificationPermission}>
                      Click here to enable
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
            </div>

            {/* Sound Alerts */}
            <div className="space-y-4">
              <h4 className="font-medium">Sound Alerts</h4>
              <div className="flex items-center justify-between">
                <Label htmlFor="sound-alerts">Enable sound alerts</Label>
                <Switch
                  id="sound-alerts"
                  checked={settings.soundAlerts}
                  onCheckedChange={(checked) => setSettings({ ...settings, soundAlerts: checked })}
                />
              </div>

              {settings.soundAlerts && (
                <div className="space-y-2">
                  <Label htmlFor="volume">Volume: {Math.round(settings.soundVolume * 100)}%</Label>
                  <input
                    id="volume"
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={settings.soundVolume}
                    onChange={(e) => setSettings({ ...settings, soundVolume: Number.parseFloat(e.target.value) })}
                    className="w-full"
                  />
                </div>
              )}
            </div>

            {/* Alert Filtering */}
            <div className="space-y-4">
              <h4 className="font-medium">Alert Filtering</h4>
              <div className="flex items-center justify-between">
                <Label htmlFor="high-severity-only">High severity alerts only</Label>
                <Switch
                  id="high-severity-only"
                  checked={settings.highSeverityOnly}
                  onCheckedChange={(checked) => setSettings({ ...settings, highSeverityOnly: checked })}
                />
              </div>
            </div>

            {/* Check Frequency */}
            <div className="space-y-4">
              <h4 className="font-medium">Check Frequency</h4>
              <Select
                value={settings.alertFrequency.toString()}
                onValueChange={(value) => setSettings({ ...settings, alertFrequency: Number.parseInt(value) })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">Every 10 seconds</SelectItem>
                  <SelectItem value="30">Every 30 seconds</SelectItem>
                  <SelectItem value="60">Every minute</SelectItem>
                  <SelectItem value="300">Every 5 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Test Alert */}
            <div className="space-y-4">
              <h4 className="font-medium">Test Alerts</h4>
              <Button onClick={testAlert} variant="outline" className="w-full bg-transparent">
                <Volume2 className="h-4 w-4 mr-2" />
                Test Alert System
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Recent Alerts Dropdown */}
      {recentAlerts.length > 0 && (
        <Dialog>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">
              Recent ({recentAlerts.length})
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Recent Alerts</DialogTitle>
              <DialogDescription>Latest anomaly alerts from the past monitoring session</DialogDescription>
            </DialogHeader>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {recentAlerts.map((alert) => (
                <Card key={alert.alert_id} className="p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">Patient #{alert.patient_id}</p>
                      <p className="text-sm text-muted-foreground">{alert.model_name || `Model ${alert.model_id}`}</p>
                    </div>
                    <div className="text-right">
                      <Badge variant={alert.severity === "high" ? "destructive" : "default"}>{alert.severity}</Badge>
                      <p className="text-xs text-muted-foreground mt-1">
                        {new Date(alert.detected_at).toLocaleTimeString()}
                      </p>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
            <Button onClick={() => setRecentAlerts([])} variant="outline" className="w-full">
              <CheckCircle className="h-4 w-4 mr-2" />
              Clear All
            </Button>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
