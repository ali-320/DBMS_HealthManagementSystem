import { type NextRequest, NextResponse } from "next/server"
import { executeQuery } from "@/lib/db"

export async function GET() {
  try {
    const patients = await executeQuery(`
      SELECT p.patient_id, p.p_name as name, p.created_at,
             COUNT(hd.data_id) as record_count,
             MAX(hd.data_id) as last_record_id
      FROM patients p
      LEFT JOIN heart_data hd ON p.patient_id = hd.patient_id
      GROUP BY p.patient_id, p.p_name, p.created_at
      ORDER BY p.created_at DESC
    `)

    return NextResponse.json(patients)
  } catch (error) {
    console.error("Error fetching patients:", error)
    return NextResponse.json({ error: "Failed to fetch patients" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { name, patient_id } = body

    const result = await executeQuery("INSERT INTO patients (patient_id, p_name, created_at) VALUES (?, ?, NOW())", [
      patient_id,
      name,
    ])

    return NextResponse.json({ patient_id, message: "Patient created successfully" })
  } catch (error) {
    console.error("Error creating patient:", error)
    return NextResponse.json({ error: "Failed to create patient" }, { status: 500 })
  }
}
