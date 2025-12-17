import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabaseClient'

type SaveNotesRequestBody = {
  company_id: number | string
  analyst_notes: string
}

type SaveNotesResponse = {
  success: boolean
  error?: string
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SaveNotesRequestBody
    
    // Log the received body for debugging
    console.log('Received saveNotes request:', { 
      company_id: body.company_id,
      company_id_type: typeof body.company_id,
      has_analyst_notes: !!body.analyst_notes 
    })
    
    const { analyst_notes } = body

    // Parse company_id to integer immediately
    const companyId = parseInt(String(body.company_id), 10)

    // Validate company_id is a number and > 0
    if (!companyId || isNaN(companyId) || companyId <= 0) {
      return NextResponse.json(
        { success: false, error: 'Company ID must be a positive integer' },
        { status: 400 }
      )
    }

    if (typeof analyst_notes !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Analyst notes must be a string' },
        { status: 400 }
      )
    }

    // Update the company in Supabase
    const { data, error } = await supabase
      .from('companies')
      .update({ analyst_notes: analyst_notes.trim() || null })
      .eq('id', companyId)
      .select()

    if (error) {
      console.error('Supabase error:', error)
      return NextResponse.json(
        {
          success: false,
          error: `No row found with company ID ${companyId}`,
        },
        { status: 400 }
      )
    }

    if (!data || data.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: `No row found with company ID ${companyId}`,
        },
        { status: 404 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('Error in saveNotes:', err)
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      },
      { status: 500 }
    )
  }
}

