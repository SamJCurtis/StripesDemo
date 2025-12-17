import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabaseClient'

type Company = {
  id: number
  name: string
  ai_summary: string
  tags: string[]
  created_at: string
  analyst_notes: string | null
  ticker_symbol: string | null
  is_public_company: boolean | null
  latest_revenue: number | null
  latest_net_income: number | null
}

type GetCompaniesResponse = {
  companies: Company[]
}

export async function GET() {
  try {
    const { data, error } = await supabase
      .from('companies')
      .select('id, name, ai_summary, tags, created_at, analyst_notes, ticker_symbol, is_public_company, latest_revenue, latest_net_income')
      .order('created_at', { ascending: false })



    if (error) {
      console.error('Supabase error:', error)
      return NextResponse.json(
        {
          companies: [],
          error: error.message || 'Failed to fetch companies',
        },
        { status: 400 }
      )
    }

    return NextResponse.json({
      companies: data || [],
    } as GetCompaniesResponse)
  } catch (err) {
    console.error('Error in getCompanies:', err)
    return NextResponse.json(
      {
        companies: [],
        error: err instanceof Error ? err.message : 'Internal server error',
      },
      { status: 500 }
    )
  }
}

