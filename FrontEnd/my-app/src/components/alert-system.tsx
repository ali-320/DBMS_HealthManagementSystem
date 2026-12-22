"use client"

import { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Bell, BellOff, Volume2, Settings, CheckCircle } from "lucide-react"
import { toast } from "sonner"
import type { AlertItem } from "@/lib/type"
import { formatDateTime, severityVariant } from "@/lib/format"

interface AlertSettings {
  sound: boolean
  browserNotifications: boolean
  highOnly: boolean
  frequency: number // seconds
  volume: number
}

interface AlertSystemProps {
  onNewAlerts?: () => void
}

export function AlertSystem({ onNewAlerts }: AlertSystemProps) {
  const [enabled, setEnabled] = useState(true)
  const [settings, setSettings] = useState<AlertSettings>({
    sound: true,
    browserNotifications: true,
    highOnly: false,
    frequency: 5,
    volume: 0.5,
  })
  const [activeCount, setActiveCount] = useState(0)
  const [recentAlerts, setRecentAlerts] = useState<AlertItem[]>([])
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)

  const knownIdsRef = useRef<Set<number> | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const settingsRef = useRef(settings)
  const onNewAlertsRef = useRef(onNewAlerts)

  useEffect(() => {
    settingsRef.current = settings
    if (audioRef.current) audioRef.current.volume = settings.volume
  }, [settings])

  useEffect(() => {
    onNewAlertsRef.current = onNewAlerts
  }, [onNewAlerts])

  useEffect(() => {
    audioRef.current = new Audio("/api/alert_sound")
    audioRef.current.volume = settingsRef.current.volume

    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {})
    }

    try {
      const saved = localStorage.getItem("pmsAlertSettings")
      if (saved) setSettings((prev) => ({ ...prev, ...JSON.parse(saved) }))
    } catch {
      // ignore bad saved settings
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem("pmsAlertSettings", JSON.stringify(settings))
    } catch {
      // ignore storage errors
    }
  }, [settings])

  const playBeeps = (severity: string) => {
    const audio = audioRef.current
    if (!audio) return
    const count = severity === "high" ? 3 : severity === "medium" ? 2 : 1
    let i = 0
    const beep = () => {
      if (i >= count || !audioRef.current) return
      audioRef.current.currentTime = 0
      audioRef.current.play().catch(() => {})
      i++
      if (i < count) setTimeout(beep, 500)
    }
    beep()
  }

  const notify = (alerts: AlertItem[]) => {
    const current = settingsRef.current
    for (const alert of alerts) {
      if (current.highOnly && alert.severity !== "high") continue
      const who = alert.patient_name || `Patient #${alert.patient_id}`

      if (alert.severity === "high") {
        toast.error("High severity alert", { description: `${who}: ${alert.message}` })
      } else {
        toast.warning("New alert", { description: `${who}: ${alert.message}` })
      }

      if (
        current.browserNotifications &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        const notification = new Notification(`Alert: ${who}`, {
          body: alert.message,
          icon: "/favicon.ico",
          tag: `alert-${alert.alert_id}`,
        })
        notification.onclick = () => {
          window.focus()
          notification.close()
        }
        if (alert.severity !== "high") {
          setTimeout(() => notification.close(), 10000)
        }
      }

      if (current.sound) playBeeps(alert.severity)
    }
  }

  const checkAlerts = async () => {
    try {
      const response = await fetch("/api/alerts?acknowledged=false&limit=50")
      if (!response.ok) return
      const alerts: AlertItem[] = await response.json()
      setActiveCount(alerts.length)

      if (knownIdsRef.current === null) {
        knownIdsRef.current = new Set(alerts.map((a) => a.alert_id))
        return
      }

      const fresh = alerts.filter((a) => !knownIdsRef.current!.has(a.alert_id))
      if (fresh.length > 0) {
        fresh.forEach((a) => knownIdsRef.current!.add(a.alert_id))
        setRecentAlerts((prev) => [...fresh, ...prev].slice(0, 10))
        notify(fresh)
        onNewAlertsRef.current?.()
      }
    } catch (error) {
      console.error("Error checking alerts:", error)
    }
  }

  useEffect(() => {
    if (!enabled) return
    checkAlerts()
    const interval = setInterval(checkAlerts, settings.frequency * 1000)
    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, settings.frequency])

  const testAlert = () => {
    notify([
      {
        alert_id: -1,
        patient_id: 0,
        reading_id: null,
        alert_type: "test",
        severity: "high",
        message: "This is a test alert.",
        details: null,
        acknowledged: false,
        created_at: new Date().toISOString(),
        patient_name: "Test Patient",
      },
    ])
  }

  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-2">
        <div className={`w-2 h-2 rounded-full ${enabled ? "bg-green-500 animate-pulse" : "bg-gray-400"}`} />
        <span className="text-xs text-muted-foreground">
          {enabled ? `Monitoring (${settings.frequency}s)` : "Alerts off"}
        </span>
      </div>

      {activeCount > 0 && (
        <Badge variant="destructive" className="animate-pulse">
          {activeCount} active
        </Badge>
      )}

      <Button size="sm" variant="outline" onClick={() => setEnabled((v) => !v)} title={enabled ? "Pause alerts" : "Resume alerts"}>
        {enabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
      </Button>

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
              <DialogDescription>New alerts detected during this session</DialogDescription>
            </DialogHeader>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {recentAlerts.map((alert) => (
                <Card key={alert.alert_id} className="p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-sm">{alert.patient_name || `Patient #${alert.patient_id}`}</p>
                      <p className="text-sm text-muted-foreground">{alert.message}</p>
                    </div>
                    <div className="text-right">
                      <Badge variant={severityVariant(alert.severity)}>{alert.severity}</Badge>
                      <p className="text-xs text-muted-foreground mt-1">{formatDateTime(alert.created_at)}</p>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
            <Button onClick={() => setRecentAlerts([])} variant="outline" className="w-full">
              <CheckCircle className="h-4 w-4 mr-2" />
              Clear List
            </Button>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline" title="Alert settings">
            <Settings className="h-4 w-4" />
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Alert Settings</DialogTitle>
            <DialogDescription>Choose how you receive alerts from the IoT monitors</DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <Label htmlFor="browser-notifications">Browser notifications</Label>
              <Switch
                id="browser-notifications"
                checked={settings.browserNotifications}
                onCheckedChange={(checked) => setSettings({ ...settings, browserNotifications: checked })}
              />
            </div>

            <div className="flex items-center justify-between">
              <Label htmlFor="high-severity-only">High severity alerts only</Label>
              <Switch
                id="high-severity-only"
                checked={settings.highOnly}
                onCheckedChange={(checked) => setSettings({ ...settings, highOnly: checked })}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="sound-alerts">Sound alerts</Label>
                <Switch
                  id="sound-alerts"
                  checked={settings.sound}
                  onCheckedChange={(checked) => setSettings({ ...settings, sound: checked })}
                />
              </div>
              {settings.sound && (
                <div className="space-y-2">
                  <Label htmlFor="volume">Volume: {Math.round(settings.volume * 100)}%</Label>
                  <input
                    id="volume"
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={settings.volume}
                    onChange={(e) => setSettings({ ...settings, volume: Number.parseFloat(e.target.value) })}
                    className="w-full"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label>Check Frequency</Label>
              <Select
                value={settings.frequency.toString()}
                onValueChange={(value) => setSettings({ ...settings, frequency: Number.parseInt(value) })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">Every 5 seconds</SelectItem>
                  <SelectItem value="10">Every 10 seconds</SelectItem>
                  <SelectItem value="30">Every 30 seconds</SelectItem>
                  <SelectItem value="60">Every minute</SelectItem>
                  <SelectItem value="300">Every 5 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button onClick={testAlert} variant="outline" className="w-full">
              <Volume2 className="h-4 w-4 mr-2" />
              Test Alert
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
