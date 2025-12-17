import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabaseClient'

type SaveCompanyRequestBody = {
  name: string
  ai_summary: string
  tags: string[]
  ticker_symbol?: string | null
  is_public_company?: boolean
  latest_revenue?: number | null
  latest_net_income?: number | null
}

type SaveCompanyResponse = {
  success: boolean
  error?: string
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SaveCompanyRequestBody
    const { name, ai_summary, tags, ticker_symbol, is_public_company, latest_revenue, latest_net_income } = body

    // Validate request body
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: 'Company name is required' },
        { status: 400 }
      )
    }

    if (!ai_summary || typeof ai_summary !== 'string' || ai_summary.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: 'AI summary is required' },
        { status: 400 }
      )
    }

    if (!Array.isArray(tags)) {
      return NextResponse.json(
        { success: false, error: 'Tags must be an array' },
        { status: 400 }
      )
    }

    const trimmedName = name.trim()

    // Check if company already exists (case-insensitive)
    // Fetch all companies and filter in JavaScript for reliable case-insensitive matching
    const { data: allCompanies, error: checkError } = await supabase
      .from('companies')
      .select('id, name')
    
    if (checkError) {
      console.error('Error checking for existing company:', checkError)
      // Continue with insert attempt - database constraint will catch duplicates
    }
    
    // Filter case-insensitively in JavaScript
    const existingCompany = allCompanies?.find(
      (c) => c.name.toLowerCase().trim() === trimmedName.toLowerCase()
    )

    if (checkError && checkError.code !== 'PGRST116') {
      // PGRST116 is "not found" error, which is expected if company doesn't exist
      console.error('Error checking for existing company:', checkError)
    }

    if (existingCompany) {
      return NextResponse.json(
        {
          success: false,
          error: 'Company already analyzed.',
        },
        { status: 400 }
      )
    }

    // Insert into Supabase
    const insertData: {
      name: string
      ai_summary: string
      tags: string[]
      ticker_symbol?: string | null
      is_public_company?: boolean
      latest_revenue?: number | null
      latest_net_income?: number | null
    } = {
      name: trimmedName,
      ai_summary: ai_summary.trim(),
      tags: tags,
    }

    // Add optional financial fields if provided (including null values)
    if (ticker_symbol !== undefined) {
      insertData.ticker_symbol = ticker_symbol
    }
    if (is_public_company !== undefined) {
      insertData.is_public_company = is_public_company
    }
    // Always include financial fields if they're provided (even if null)
    // This ensures we can explicitly set null in the database
    if (latest_revenue !== undefined) {
      insertData.latest_revenue = latest_revenue
    }
    if (latest_net_income !== undefined) {
      insertData.latest_net_income = latest_net_income
    }
    
    // Log the data being inserted for debugging
    console.log('Saving company with financials:', {
      name: trimmedName,
      latest_revenue: insertData.latest_revenue,
      latest_net_income: insertData.latest_net_income,
    })

    const { data, error } = await supabase
      .from('companies')
      .insert([insertData])
      .select()

    if (error) {
      console.error('Supabase error:', error)
      
      // Check if error is due to unique constraint violation
      if (error.code === '23505' || error.message?.includes('duplicate') || error.message?.includes('unique')) {
        return NextResponse.json(
          {
            success: false,
            error: 'Company already analyzed.',
          },
          { status: 400 }
        )
      }
      
      return NextResponse.json(
        {
          success: false,
          error: error.message || 'Failed to save company to database',
        },
        { status: 400 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('Error in saveCompany:', err)
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      },
      { status: 500 }
    )
  }
}

