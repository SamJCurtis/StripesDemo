import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabaseClient'
import YahooFinance from 'yahoo-finance2'

const yf = new YahooFinance()

const STRIPES_PORTFOLIO = [
  'A24',
  'On Running',
  'Monday.com',
  'Erewhon',
  'Pleo',
  'Vuori',
  'Axonius',
  'KHAITE',
  'Island',
  'Siete Foods',
  'GoFundMe',
  'GrubHub',
  'Levain Bakery',
  'Just Salad',
  'Ramp',
  'Udemy',
  'Fireblocks',
  'Orca Security',
  'Remitly',
  'Verbit',
  'Balto',
]

type AnalyzeRequestBody = {
  name: string
}

type AnalyzeResponseBody = {
  success: boolean
  ai_summary?: string
  tags?: string[]
  already_in_portfolio?: boolean
  ticker_symbol?: string | null
  is_public_company?: boolean
  latest_revenue?: number | null
  latest_net_income?: number | null
  candidate_for_research?: boolean
  reasoning?: string
  error?: string
}

type Stage1Response = {
  ticker_symbol: string | null
  is_public_company: boolean
}

type Stage2Response = {
  ai_summary: string
  tags: string[]
  already_in_portfolio: boolean
  ticker?: string | null
  is_public?: boolean | null
  candidate_for_research: boolean
  reasoning: string
}

// Helper function to call OpenAI API
async function callOpenAI(prompt: string): Promise<string> {
    const openaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-3.5-turbo',
        messages: [
          {
            role: 'user',
          content: prompt,
        },
        ],
        temperature: 0.3,
      response_format: { type: 'json_object' },
      }),
  })

  if (!openaiRes.ok) {
    const errorData = await openaiRes.json().catch(() => ({}))
    throw new Error(errorData.error?.message || `OpenAI API error: ${openaiRes.statusText}`)
  }

  const data = await openaiRes.json()
  const message = data?.choices?.[0]?.message?.content

    if (!message) {
    throw new Error('No response from OpenAI')
  }

  return message
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as AnalyzeRequestBody
    const { name } = body

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json(
        { success: false, error: 'Company name is required' },
        { status: 400 }
      )
    }

    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { success: false, error: 'OpenAI API key is not configured' },
        { status: 500 }
      )
    }

    const trimmedName = name.trim()

    // ============================================
    // CHECK FOR DUPLICATE COMPANY (BEFORE ANALYSIS)
    // ============================================
    const { data: allCompanies, error: checkError } = await supabase
      .from('companies')
      .select('id, name')
    
    if (checkError) {
      console.error('Error checking for existing company:', checkError)
      // Continue with analysis - database constraint will catch duplicates
    }
    
    // Filter case-insensitively in JavaScript
    const existingCompany = allCompanies?.find(
      (c) => c.name.toLowerCase().trim() === trimmedName.toLowerCase()
    )

    if (existingCompany) {
      return NextResponse.json(
        {
          success: false,
          error: 'Company already analyzed.',
        },
        { status: 400 }
      )
    }

    // Check if company is already in portfolio (case-insensitive)
    const isInPortfolio = STRIPES_PORTFOLIO.some(
      (portfolioCompany) =>
        portfolioCompany.toLowerCase() === trimmedName.toLowerCase()
    )

    const portfolioList = STRIPES_PORTFOLIO.join(', ')

    // ============================================
    // STAGE 1: Identify company & public info
    // ============================================
    let stage1Result: Stage1Response = {
      ticker_symbol: null,
      is_public_company: false,
    }

    try {
      const stage1Prompt = `Identify if the following company is publicly traded and provide its ticker symbol if applicable.

Company name: ${trimmedName}

Return a JSON object only with:
- ticker_symbol: The stock ticker symbol if the company is publicly traded and you can verify it (e.g., "AAPL" for Apple, "MSFT" for Microsoft, "AMZN" for Amazon, "TSLA" for Tesla). For well-known public companies, you should be able to provide this. Set to null if the company is private, unknown, or the ticker cannot be verified. DO NOT hallucinate ticker symbols.
- is_public_company: true if the company is publicly traded and you can verify this, false if private, unknown, or uncertain

Only determine if the company is publicly traded and provide the ticker symbol. Do not generate AI summary, tags, or portfolio fit analysis.`

      const stage1Message = await callOpenAI(stage1Prompt)
      const stage1Data = JSON.parse(stage1Message) as Partial<Stage1Response>

      stage1Result = {
        ticker_symbol:
          stage1Data.ticker_symbol && typeof stage1Data.ticker_symbol === 'string' && stage1Data.ticker_symbol.trim() !== ''
            ? stage1Data.ticker_symbol.trim()
            : null,
        is_public_company:
          typeof stage1Data.is_public_company === 'boolean' ? stage1Data.is_public_company : false,
      }

      // Log stage 1 result for verification
      console.log('Stage 1 result:', stage1Result)
    } catch (stage1Error) {
      console.error('Stage 1 error:', stage1Error)
      // Continue with defaults if stage 1 fails
    }

    // ============================================
    // STAGE 2: AI summary, tags, and investment recommendation
    // ============================================
    let stage2Result: Stage2Response = {
      ai_summary: 'Unable to find information for this company or unsure which company is referred to.',
      tags: [],
      already_in_portfolio: isInPortfolio,
      ticker: stage1Result.ticker_symbol,
      is_public: stage1Result.is_public_company,
      candidate_for_research: false,
      reasoning: 'More research needed to determine fit.',
    }

    try {
      let stage2Prompt: string

      if (isInPortfolio) {
        const tickerInfo = stage1Result.ticker_symbol 
          ? `The company has ticker symbol ${stage1Result.ticker_symbol} and is publicly traded. Use this ticker symbol to provide factual information about the company.`
          : `The company is private (not publicly traded). Use your general knowledge about this company to provide the summary.`

        stage2Prompt = `You are an investment analyst evaluating a company for Stripes Capital. The company "${trimmedName}" is already in Stripes Capital's portfolio. The following is the authoritative list of Stripes portfolio companies: ${portfolioList}

Company information:
- Company name: ${trimmedName}
- Ticker symbol: ${stage1Result.ticker_symbol || 'null (private company)'}
- Is public company: ${stage1Result.is_public_company}
- Already in portfolio: true

INSTRUCTIONS:
${tickerInfo}
- State clearly that "This company is already in Stripes' portfolio"
- Explain why it fits historically with Stripes' investment thesis
- Use factual information about the company based on the ticker symbol (if public) or general knowledge (if private)
- Reference the STRIPES_PORTFOLIO context to show how it fits with other portfolio companies
- Stripes Capital invests in diverse growth-stage companies across categories such as SaaS, consumer brands, marketplaces, movie studios, entertainment, technology, and more
- Only return "Unable to find information" if you truly cannot find any information about this company

Return a JSON object only with:
- ticker: ${stage1Result.ticker_symbol || 'null'} (use the ticker symbol provided, or null if private)
- is_public: ${stage1Result.is_public_company} (use the is_public_company value provided)
- candidate_for_research: true (since it's already in portfolio)
- reasoning: 2-3 sentence explanation of why this company fits with Stripes' portfolio and investment thesis. Use factual information based on the ticker symbol (if public) or general knowledge (if private).
- ai_summary: 2-3 sentence factual summary stating the company is already in the portfolio and why it fits historically. Use the ticker symbol or general knowledge to provide accurate information.
- tags: array of relevant categories or descriptors for the company (e.g., ["Consumer Brand", "Marketplace", "Entertainment", "Tech"])
- already_in_portfolio: true`
      } else {
        const tickerInfo = stage1Result.ticker_symbol 
          ? `The company has ticker symbol ${stage1Result.ticker_symbol} and is publicly traded. Use this ticker symbol to provide factual information about the company's business, market position, and financial characteristics.`
          : `The company is private (not publicly traded). Use your general knowledge about this company and the STRIPES_PORTFOLIO context to provide the summary.`

        // Format financial data for prompt (will be null for new companies, fetched in Stage 3)
        const financialInfo = stage1Result.ticker_symbol && stage1Result.is_public_company
          ? `\n- Latest Revenue: Not yet available (will be fetched after analysis)`
          : ''

        stage2Prompt = `You are an investment analyst evaluating a company for Stripes Capital. Evaluate if the following company fits Stripes Capital's investment thesis.

The following is the authoritative list of existing Stripes portfolio companies: ${portfolioList}

IMPORTANT: Do NOT assume the company is in the portfolio unless it appears in the list above. Only use the provided list as the source of truth for portfolio membership.

STRUCTURED COMPANY DATA (use ONLY this information):
Company Name: ${trimmedName}
Ticker Symbol: ${stage1Result.ticker_symbol || 'null'}
Is Public: ${stage1Result.is_public_company}${financialInfo}
Already in Portfolio: false

KEY EVALUATION CRITERIA:
1. PRIMARY FACTOR - Company Size/Stage:
   - Stripes invests in GROWTH-STAGE companies, NOT large public companies
   - Large public companies (e.g., Microsoft/MSFT, Apple/AAPL, Amazon/AMZN, Google/GOOGL, Meta/FB) are TOO LARGE and NOT suitable for Stripes' portfolio
   - Growth-stage companies are typically: private companies, recently public companies with smaller market caps, or mid-stage companies with strong growth potential
   - If the company is a large, established public company, mark candidate_for_research: false

2. SECONDARY FACTORS:
   - Fit with Stripes' portfolio patterns: consumer brands, entertainment, software/SaaS, wellness, marketplaces, etc.
   - Public/private status (private companies are often better fits for growth-stage investing)
   - Market position and financial information if available
   - Growth potential and alignment with existing portfolio companies

INSTRUCTIONS:
- Using ONLY the information provided above, evaluate whether this company is suitable for Stripes' growth-stage portfolio
- Do NOT attempt to look up the company on the internet or infer data not provided
- Evaluate the company's SIZE and STAGE first - this is the most important factor
- Large public companies (MSFT, AAPL, AMZN, GOOGL, etc.) should be marked as candidate_for_research: false with reasoning about size
- Only mark candidate_for_research: true if the company is GROWTH-STAGE AND fits the portfolio patterns
- Provide reasoning based on the provided data: size (inferred from ticker if well-known large company), public/private status, portfolio fit
- If unsure or the company is too large, respond with candidate_for_research: false and explain why
- Stripes Capital invests in diverse growth-stage companies across categories such as SaaS, consumer brands, marketplaces, movie studios, entertainment, technology, and more
- Reference the STRIPES_PORTFOLIO companies to show similarities or differences
- Only return "Unable to find information" if the company name is truly ambiguous or cannot be identified from the provided data

EXAMPLES:
Example 1:
  Company Name: A24
  Ticker Symbol: null
  Is Public: false
  Reasoning: Film production company with successful releases, aligns with Stripes' entertainment investments. Growth-stage private company suitable for portfolio.
  candidate_for_research: true

Example 2:
  Company Name: Apple Inc.
  Ticker Symbol: AAPL
  Is Public: true
  Reasoning: Large public company with market cap in trillions, too big for growth-stage portfolio. Stripes focuses on growth-stage companies, not established tech giants.
  candidate_for_research: false

Return a JSON object only with:
- ticker: ${stage1Result.ticker_symbol || 'null'} (use the ticker symbol provided, or null if private)
- is_public: ${stage1Result.is_public_company} (use the is_public_company value provided)
- candidate_for_research: boolean (true only if the company is GROWTH-STAGE AND fits the portfolio, false if too large or doesn't fit)
- reasoning: string (2-3 sentence explanation focusing on company size/stage and fit based on the provided data. If too large, explain why. If growth-stage and fits, explain alignment with portfolio.)
- ai_summary: 2-3 sentence factual summary of how well the company fits with Stripes' portfolio and investment thesis based on the provided data. Only return "Unable to find information for this company or unsure which company is referred to." if truly no information can be determined from the provided data.
- tags: array of relevant categories or descriptors for the company (e.g., ["Consumer Brand", "Marketplace", "Entertainment", "Tech"]), OR empty array [] ONLY if truly no information can be determined
- already_in_portfolio: false`
      }

      const stage2Message = await callOpenAI(stage2Prompt)
      
      // Parse JSON response safely
      let stage2Data: Partial<Stage2Response>
      try {
        stage2Data = JSON.parse(stage2Message) as Partial<Stage2Response>
      } catch (parseError) {
        console.error('Stage 2 JSON parse error:', parseError)
        console.error('Raw response:', stage2Message)
        throw new Error(`Failed to parse Stage 2 response as JSON: ${parseError instanceof Error ? parseError.message : 'Unknown error'}`)
      }

      // Validate and set stage 2 response
      if (stage2Data.ai_summary && Array.isArray(stage2Data.tags)) {
        stage2Result = {
          ai_summary: stage2Data.ai_summary,
          tags: stage2Data.tags,
          already_in_portfolio: isInPortfolio,
          ticker: stage2Data.ticker !== undefined ? stage2Data.ticker : stage1Result.ticker_symbol,
          is_public: stage2Data.is_public !== undefined ? stage2Data.is_public : stage1Result.is_public_company,
          candidate_for_research: typeof stage2Data.candidate_for_research === 'boolean' ? stage2Data.candidate_for_research : false,
          reasoning: typeof stage2Data.reasoning === 'string' && stage2Data.reasoning.trim() !== '' 
            ? stage2Data.reasoning 
            : 'More research needed to determine fit.',
        }
      }

      // Log the stage 2 result for verification
      console.log('Stage 2 result:', {
        ai_summary: stage2Result.ai_summary,
        candidate_for_research: stage2Result.candidate_for_research,
        reasoning: stage2Result.reasoning,
      })

      // Check if the AI response indicates uncertainty
      const summaryLower = stage2Result.ai_summary.toLowerCase()
      const isUncertain =
        summaryLower.includes('unable to find information') ||
        summaryLower.includes('unable to find') ||
        summaryLower.includes('unsure which company') ||
        summaryLower.includes('unsure which') ||
        (summaryLower.includes('uncertain') && stage2Result.tags.length === 0)

      if (isUncertain) {
        stage2Result = {
          ai_summary: 'Unable to find information for this company or unsure which company is referred to.',
          tags: [],
          already_in_portfolio: isInPortfolio,
          ticker: stage1Result.ticker_symbol,
          is_public: stage1Result.is_public_company,
          candidate_for_research: false,
          reasoning: 'More research needed to determine fit.',
        }
        console.log('Stage 2: Marked as uncertain, using default response')
      }
    } catch (stage2Error) {
      console.error('Stage 2 error:', stage2Error)
      // Use default uncertain response if stage 2 fails
    }

    // ============================================
    // STAGE 3: Fetch financials from Yahoo Finance
    // ============================================
    let financialData = {
      latest_revenue: null as number | null,
      latest_net_income: null as number | null,
    }

    if (stage1Result.is_public_company && stage1Result.ticker_symbol) {
      try {
        console.log(`Stage 3: Fetching financials for ticker ${stage1Result.ticker_symbol}`)
        
        // Fetch quote summary which includes financial data
        const quoteSummary: any = await yf.quoteSummary(stage1Result.ticker_symbol, {
          modules: ['incomeStatementHistory', 'incomeStatementHistoryQuarterly'],
        })

        // Extract latest revenue and net income from income statement
        // Try incomeStatementHistory first (annual), then quarterly
        let latestStatement: any = null
        
        if (quoteSummary?.incomeStatementHistory?.incomeStatementHistory?.length > 0) {
          latestStatement = quoteSummary.incomeStatementHistory.incomeStatementHistory[0]
        } else if (quoteSummary?.incomeStatementHistoryQuarterly?.incomeStatementHistory?.length > 0) {
          latestStatement = quoteSummary.incomeStatementHistoryQuarterly.incomeStatementHistory[0]
        }

        if (latestStatement) {
          // Extract revenue (could be totalRevenue, revenue, or totalRevenueRaw)
          financialData.latest_revenue = 
            latestStatement.totalRevenue || 
            latestStatement.totalRevenueRaw || 
            latestStatement.revenue || 
            null

          // Extract net income (could be netIncome, netIncomeRaw, or netIncomeCommonStockholders)
          financialData.latest_net_income = 
            latestStatement.netIncome || 
            latestStatement.netIncomeRaw || 
            latestStatement.netIncomeCommonStockholders || 
            null
        }

        // Log the financial data for verification
        console.log('Stage 3 Yahoo Finance:', {
          latestRevenue: financialData.latest_revenue,
          latestNetIncome: financialData.latest_net_income,
        })

        // Update company in Supabase if it exists (match by name, case-insensitive)
        // This handles cases where a company is re-analyzed or financials are updated
        if (financialData.latest_revenue !== null || financialData.latest_net_income !== null) {
          try {
            // Fetch all companies and find by name (case-insensitive)
            const { data: allCompanies, error: findError } = await supabase
              .from('companies')
              .select('id, name')
            
            if (findError) {
              console.error('Error finding company for financial update:', findError)
            } else {
              const existingCompany = allCompanies?.find(
                (c: { id: number; name: string }) => c.name.toLowerCase().trim() === trimmedName.toLowerCase()
              )

              if (existingCompany) {
                // Update the existing company with financial data
                // Only update financial fields, do not overwrite analyst_notes, ai_summary, or tags
                const updateData: {
                  latest_revenue?: number | null
                  latest_net_income?: number | null
                  ticker_symbol?: string | null
                  is_public_company?: boolean
                } = {
                  ticker_symbol: stage1Result.ticker_symbol,
                  is_public_company: stage1Result.is_public_company,
                }

                if (financialData.latest_revenue !== null) {
                  updateData.latest_revenue = financialData.latest_revenue
                }
                if (financialData.latest_net_income !== null) {
                  updateData.latest_net_income = financialData.latest_net_income
                }

                const { error: updateError } = await supabase
                  .from('companies')
                  .update(updateData)
                  .eq('id', existingCompany.id)

                if (updateError) {
                  console.error('Error updating company financials in Supabase:', updateError)
                } else {
                  console.log('Successfully updated company financials in Supabase')
                }
              } else {
                console.log('Company not found in database, financials will be saved when company is created')
              }
            }
          } catch (dbError) {
            console.error('Error updating company financials in database:', dbError)
            // Continue even if database update fails - financials are still returned to frontend
          }
        }
      } catch (yahooError) {
        console.error('Stage 3 Yahoo Finance error:', yahooError)
        // Continue without financial data if Yahoo Finance fails
      }
    } else {
      console.log('Stage 3: Skipped (not a public company or no ticker symbol)')
    }

    // ============================================
    // Combine results and return
    // ============================================
    const response: AnalyzeResponseBody = {
      success: true,
      ticker_symbol: stage1Result.ticker_symbol,
      is_public_company: stage1Result.is_public_company,
      latest_revenue: financialData.latest_revenue,
      latest_net_income: financialData.latest_net_income,
      ai_summary: stage2Result.ai_summary,
      tags: stage2Result.tags,
      already_in_portfolio: stage2Result.already_in_portfolio,
      candidate_for_research: stage2Result.candidate_for_research,
      reasoning: stage2Result.reasoning,
    }

    return NextResponse.json(response)
  } catch (err) {
    console.error('Error in analyzeCompany:', err)
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Internal server error',
      },
      { status: 400 }
    )
  }
}
