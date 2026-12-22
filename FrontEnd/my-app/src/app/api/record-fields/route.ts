import { type NextRequest, NextResponse } from "next/server"
import { readStore, updateStore } from "@/lib/store"

export const dynamic = "force-dynamic"

// GET /api/record-fields
// Returns the saved field names used by the clinical record form.
export async function GET() {
  try {
    const data = await readStore()
    return NextResponse.json(data.record_fields)
  } catch (error) {
    console.error("Error fetching record fields:", error)
    return NextResponse.json({ error: "Failed to fetch record fields" }, { status: 500 })
  }
}

// DELETE /api/record-fields?name=Blood%20Pressure
// Removes a saved field name from the picker. Existing records keep their values.
export async function DELETE(request: NextRequest) {
  try {
    const name = (new URL(request.url).searchParams.get("name") ?? "").trim()
    if (!name) {
      return NextResponse.json({ error: "name is required" }, { status: 400 })
    }

    const key = name.toLowerCase()
    const removed = await updateStore((data) => {
      const before = data.record_fields.length
      data.record_fields = data.record_fields.filter((field) => field.toLowerCase() !== key)
      return data.record_fields.length < before
    })

    if (!removed) {
      return NextResponse.json({ error: "Field not found" }, { status: 404 })
    }

    return NextResponse.json({ message: "Field removed" })
  } catch (error) {
    console.error("Error removing record field:", error)
    return NextResponse.json({ error: "Failed to remove record field" }, { status: 500 })
  }
}
