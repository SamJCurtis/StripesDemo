'use client'

import { useState, useEffect } from 'react'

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

export default function Page() {
  const [companyName, setCompanyName] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<string | null>(null)
  const [tags, setTags] = useState<string[]>([])
  const [savedMessage, setSavedMessage] = useState<string | null>(null)
  const [tickerSymbol, setTickerSymbol] = useState<string | null>(null)
  const [isPublicCompany, setIsPublicCompany] = useState<boolean>(false)
  const [financials, setFinancials] = useState<{
    latest_revenue: number | null
    latest_net_income: number | null
  }>({
    latest_revenue: null,
    latest_net_income: null,
  })
  const [companies, setCompanies] = useState<Company[]>([])
  const [isLoadingCompanies, setIsLoadingCompanies] = useState(false)
  const [notes, setNotes] = useState<Record<number, string>>({})
  const [savingNotes, setSavingNotes] = useState<Record<number, boolean>>({})
  const [notesSaved, setNotesSaved] = useState<Record<number, boolean>>({})
  const [companyExists, setCompanyExists] = useState<boolean>(false)
  const [candidateForResearch, setCandidateForResearch] = useState<boolean>(false)
  const [reasoning, setReasoning] = useState<string | null>(null)

  const fetchCompanies = async () => {
    setIsLoadingCompanies(true)
    try {
      const res = await fetch('/api/getCompanies')
      const data = await res.json()
      if (data.companies) {
        setCompanies(data.companies)
        // Initialize notes state with existing analyst_notes
        const notesMap: Record<number, string> = {}
        data.companies.forEach((company: Company) => {
          notesMap[company.id] = company.analyst_notes || ''
        })
        setNotes(notesMap)
      }
    } catch (err) {
      console.error('Error fetching companies:', err)
    } finally {
      setIsLoadingCompanies(false)
    }
  }

  const loadCompanyData = async (name: string) => {
    try {
      const res = await fetch('/api/getCompanies')
      const data = await res.json()
      if (data.companies) {
        // Find company by name (case-insensitive)
        const company = data.companies.find(
          (c: Company) => c.name.toLowerCase() === name.toLowerCase()
        )
        
        if (company) {
          // Populate state with fetched company data
          setSummary(company.ai_summary || null)
          setTags(company.tags || [])
          setTickerSymbol(company.ticker_symbol || null)
          setIsPublicCompany(company.is_public_company === true)
          // Normalize financial values using nullish coalescing
          setFinancials({
            latest_revenue: company.latest_revenue ?? null,
            latest_net_income: company.latest_net_income ?? null,
          })
          setCompanyExists(true) // Company exists in database
          
          // Also update notes if this company is in the list
          if (company.id) {
            setNotes((prev) => ({
              ...prev,
              [company.id]: company.analyst_notes || '',
            }))
          }
        }
      }
    } catch (err) {
      console.error('Error loading company data:', err)
    }
  }

  const handleSaveNotes = async (companyId: number) => {
    // Validate company ID
    if (!companyId || typeof companyId !== 'number' || companyId <= 0) {
      console.error('Invalid company ID:', companyId)
      return
    }

    // Log before calling saveNotes
    console.log('Saving notes for company ID:', companyId, typeof companyId)

    setSavingNotes((prev) => ({ ...prev, [companyId]: true }))
    setNotesSaved((prev) => ({ ...prev, [companyId]: false }))

    try {
      const requestBody = {
        company_id: companyId,
        analyst_notes: notes[companyId] || '',
      }

      const res = await fetch('/api/saveNotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      })

      const data = await res.json()

      if (!res.ok || !data.success) {
        console.error('Failed to save notes:', {
          error: data.error,
          company_id: companyId,
          status: res.status,
        })
        return
      }

      // Show confirmation
      setNotesSaved((prev) => ({ ...prev, [companyId]: true }))
      setTimeout(() => {
        setNotesSaved((prev) => ({ ...prev, [companyId]: false }))
      }, 2000)

      // Update the company in the list
      setCompanies((prev) =>
        prev.map((company) =>
          company.id === companyId
            ? { ...company, analyst_notes: notes[companyId] || null }
            : company
        )
      )
    } catch (err) {
      console.error('Error saving notes:', err)
    } finally {
      setSavingNotes((prev) => ({ ...prev, [companyId]: false }))
    }
  }

  useEffect(() => {
    fetchCompanies()
  }, [])

  // Check if company exists when company name changes
  useEffect(() => {
    const checkCompanyExists = async () => {
      if (!companyName.trim()) {
        setCompanyExists(false)
        return
      }

      try {
        const res = await fetch('/api/getCompanies')
        const data = await res.json()
        if (data.companies) {
          const exists = data.companies.some(
            (c: Company) => c.name.toLowerCase() === companyName.trim().toLowerCase()
          )
          setCompanyExists(exists)
        }
      } catch (err) {
        console.error('Error checking if company exists:', err)
        setCompanyExists(false)
      }
    }

    // Debounce the check
    const timeoutId = setTimeout(checkCompanyExists, 300)
    return () => clearTimeout(timeoutId)
  }, [companyName])

  // Format currency values to human-readable form (handles nulls and converts to M/B/K)
  const formatCurrency = (value: number | null | undefined): string => {
    if (value === null || value === undefined || isNaN(value)) return 'N/A'
    
    const absValue = Math.abs(value)
    
    if (absValue >= 1_000_000_000_000) {
      // Trillions
      return `$${(absValue / 1_000_000_000_000).toFixed(1)}T`
    } else if (absValue >= 1_000_000_000) {
      // Billions
      return `$${(absValue / 1_000_000_000).toFixed(1)}B`
    } else if (absValue >= 1_000_000) {
      // Millions
      return `$${(absValue / 1_000_000).toFixed(1)}M`
    } else if (absValue >= 1_000) {
      // Thousands
      return `$${(absValue / 1_000).toFixed(1)}K`
    } else {
      // Less than 1000
      return `$${absValue.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
    }
  }

  const handleAnalyze = async () => {
    if (!companyName.trim()) {
      setError('Please enter a company name')
      return
    }

    setError(null)
    setSavedMessage(null)
    setIsLoading(true)
    setSummary(null)
    setTags([])
    setTickerSymbol(null)
    setIsPublicCompany(false)
    setFinancials({ latest_revenue: null, latest_net_income: null })
    setCompanyExists(false) // Reset company exists state when starting new analysis

    try {
      // Step 1: Analyze company with AI
      const analyzeRes = await fetch('/api/analyzeCompany', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: companyName }),
      })

      const analyzeData = await analyzeRes.json()

      // Check if the response indicates success
      if (!analyzeRes.ok || analyzeData.success === false) {
        // Handle error response
        const errorMessage = analyzeData.error || 'Failed to analyze company'
        setError(errorMessage)
        setCompanyExists(analyzeData.error?.includes('already analyzed') || false)
        
        // Clear all analysis results on error
        setSummary(null)
        setTags([])
        setTickerSymbol(null)
        setIsPublicCompany(false)
        setFinancials({ latest_revenue: null, latest_net_income: null })
        setCandidateForResearch(false)
        setReasoning(null)
        
        // If company already analyzed, load existing data
        if (analyzeData.error?.includes('already analyzed')) {
          await loadCompanyData(companyName)
          await fetchCompanies()
        }
        return
      }

      // Success case - clear any previous errors
      setError(null)
      setCompanyExists(false)

      // Log the returned JSON to console
      console.log('AI Response:', analyzeData)

      // Update state with the response
      if (analyzeData.ai_summary) {
        setSummary(analyzeData.ai_summary)
      }
      if (Array.isArray(analyzeData.tags)) {
        setTags(analyzeData.tags)
      }
      if (analyzeData.ticker_symbol !== undefined) {
        setTickerSymbol(analyzeData.ticker_symbol)
      }
      if (typeof analyzeData.is_public_company === 'boolean') {
        setIsPublicCompany(analyzeData.is_public_company)
      }
      if (typeof analyzeData.candidate_for_research === 'boolean') {
        setCandidateForResearch(analyzeData.candidate_for_research)
      }
      if (analyzeData.reasoning) {
        setReasoning(analyzeData.reasoning)
      }
      // Normalize financial values from API response using nullish coalescing
      const normalizedFinancials = {
        latest_revenue: analyzeData.latest_revenue ?? null,
        latest_net_income: analyzeData.latest_net_income ?? null,
      }
      setFinancials(normalizedFinancials)

      // Log financials for debugging
      console.log('Financials from API:', {
        latest_revenue: analyzeData.latest_revenue,
        latest_net_income: analyzeData.latest_net_income,
        normalized: normalizedFinancials,
      })

      // Step 2: Save company to database (including financials if available)
      // Use values directly from analyzeData to avoid React state update timing issues
      const savePayload = {
        name: companyName,
        ai_summary: analyzeData.ai_summary,
        tags: analyzeData.tags,
        ticker_symbol: analyzeData.ticker_symbol,
        is_public_company: analyzeData.is_public_company,
        latest_revenue: normalizedFinancials.latest_revenue,
        latest_net_income: normalizedFinancials.latest_net_income,
      }
      
      console.log('Saving company with payload:', savePayload)
      
      const saveRes = await fetch('/api/saveCompany', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(savePayload),
      })

      const saveData = await saveRes.json()

      if (!saveRes.ok || !saveData.success) {
        // Log save errors but don't show to user (analysis already succeeded)
        console.error('Failed to save company:', saveData.error)
        setSavedMessage(null)
      } else {
        setSavedMessage('Company saved successfully!')
        // Clear message after 3 seconds
        setTimeout(() => setSavedMessage(null), 3000)
        // Re-fetch companies to update the list (but don't set companyExists to true)
        // This keeps the analysis results visible until page refresh
        await fetchCompanies()
        // Don't call loadCompanyData here - it would set companyExists=true and hide the results
      }
    } catch (err) {
      setError('An error occurred while analyzing. Please try again.')
      console.error('Error:', err)
    } finally {
      setIsLoading(false)
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleAnalyze()
    }
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      {/* Stripes Header */}
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col">
            <h1 className="text-2xl font-semibold tracking-wide text-black uppercase mb-1">
              STRIPES
            </h1>
            <p className="text-sm text-gray-600 font-normal">
              Internal Company Research Tool
            </p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mx-auto">
          <div className="bg-white rounded-lg shadow-lg p-8">
            <h2 className="text-3xl font-bold text-gray-900 mb-8 text-center">
              Company Analyzer
            </h2>
            
            {/* Form Section */}
            <div className="space-y-4">
              <div>
                <label 
                  htmlFor="company-name" 
                  className="block text-sm font-medium text-gray-700 mb-2"
                >
                  Company Name
                </label>
                <input
                  id="company-name"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="Enter company name..."
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all"
                  disabled={isLoading}
                />
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
                  {error}
                </div>
              )}

              {savedMessage && (
                <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg">
                  {savedMessage}
                </div>
              )}

              <button
                onClick={handleAnalyze}
                disabled={isLoading || !companyName.trim() || companyExists}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed text-white font-semibold py-3 px-6 rounded-lg transition-colors duration-200 shadow-md hover:shadow-lg"
              >
                {isLoading ? (
                  <span className="flex items-center justify-center">
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Analyzing...
                  </span>
                ) : (
                  'Analyze'
                )}
              </button>
            </div>

            {/* Results Placeholder Section */}
            {(summary || tags.length > 0 || isLoading) && !companyExists && (
              <div className="mt-8 pt-8 border-t border-gray-200">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-semibold text-gray-900">
                    Analysis Results
                  </h2>
                  {tickerSymbol && (
                    <span className="text-sm font-medium text-gray-600 bg-gray-100 px-3 py-1 rounded">
                      {tickerSymbol}
                    </span>
                  )}
                </div>
                
                {/* AI Summary Placeholder */}
                <div className="mb-6">
                  <h3 className="text-sm font-medium text-gray-700 mb-2">
                    AI Summary
                  </h3>
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 min-h-[100px]">
                    {isLoading ? (
                      <div className="flex items-center justify-center text-gray-400">
                        <svg className="animate-spin h-6 w-6 mr-2" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Generating summary...
                      </div>
                    ) : summary ? (
                      <p className="text-gray-700">{summary}</p>
                    ) : (
                      <p className="text-gray-400 italic">Summary will appear here...</p>
                    )}
                  </div>
                </div>

                {/* Investment Recommendation */}
                {reasoning && (
                  <div className="mb-6">
                    <h3 className="text-sm font-medium text-gray-700 mb-2">
                      Investment Recommendation
                    </h3>
                    <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                      <div className="flex items-start gap-3">
                        {candidateForResearch ? (
                          <div className="flex-shrink-0 mt-0.5">
                            <svg className="w-5 h-5 text-green-600" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                            </svg>
                          </div>
                        ) : (
                          <div className="flex-shrink-0 mt-0.5">
                            <svg className="w-5 h-5 text-red-600" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                            </svg>
                          </div>
                        )}
                        <div className="flex-1">
                          <div className="mb-2">
                            <span className={`inline-block px-3 py-1 rounded-full text-xs font-semibold ${
                              candidateForResearch 
                                ? 'bg-green-100 text-green-800' 
                                : 'bg-red-100 text-red-800'
                            }`}>
                              {candidateForResearch ? 'Candidate for Research' : 'Not a Fit'}
                            </span>
                          </div>
                          <p className="text-sm text-gray-700">{reasoning}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tags Placeholder */}
                <div>
                  <h3 className="text-sm font-medium text-gray-700 mb-2">
                    Tags
                  </h3>
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 min-h-[60px]">
                    {isLoading ? (
                      <div className="flex items-center justify-center text-gray-400">
                        <svg className="animate-spin h-5 w-5 mr-2" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Generating tags...
                      </div>
                    ) : tags.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {tags.map((tag, index) => (
                          <span
                            key={index}
                            className="inline-block bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm font-medium"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-gray-400 italic">Tags will appear here...</p>
                    )}
                  </div>
                </div>

                {/* Financials Section - Inside Results Section */}
                <div className="mt-6">
                  <h3 className="text-sm font-medium text-gray-700 mb-2">
                    Financials
                  </h3>
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                    {isLoading ? (
                      <div className="flex items-center justify-center text-gray-400">
                        <svg className="animate-spin h-5 w-5 mr-2" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Fetching financials...
                      </div>
                    ) : financials && (financials.latest_revenue !== null || financials.latest_net_income !== null) ? (
                      <div className="space-y-3">
                        {financials.latest_revenue !== null && (
                          <div>
                            <span className="text-sm font-semibold text-gray-700">
                              Revenue (latest annual report):
                            </span>{' '}
                            <span className="text-sm text-gray-900 ml-2">
                              {formatCurrency(financials.latest_revenue)}
                            </span>
                          </div>
                        )}
                        {financials.latest_net_income !== null && (
                          <div>
                            <span className="text-sm font-semibold text-gray-700">
                              Net Income (latest annual report):
                            </span>{' '}
                            <span className="text-sm text-gray-900 ml-2">
                              {formatCurrency(financials.latest_net_income)}
                            </span>
                          </div>
                        )}
                        {(isPublicCompany === true || tickerSymbol) && (
                          <div className="pt-2 border-t border-gray-200 mt-3">
                            <span className="text-xs text-gray-500">
                              {isPublicCompany === true ? 'Status: Public Company' : 'Status: Company'}
                              {tickerSymbol && ` • Ticker: ${tickerSymbol}`}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm text-gray-500 italic">
                        Financial data not available at this time
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Saved Companies History */}
            <div className="mt-8 pt-8 border-t border-gray-200">
              <h2 className="text-xl font-semibold text-gray-900 mb-4">
                Saved Companies
              </h2>
              
              {isLoadingCompanies ? (
                <div className="flex items-center justify-center py-8 text-gray-400">
                  <svg className="animate-spin h-6 w-6 mr-2" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Loading companies...
                </div>
              ) : companies.length === 0 ? (
                <p className="text-gray-400 italic text-center py-8">
                  No companies saved yet. Analyze a company to get started.
                </p>
              ) : (
                <div className="space-y-4">
                  {companies.map((company) => (
                    <div
                      key={company.id}
                      className="bg-gray-50 border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow"
                    >
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <h3 className="text-lg font-semibold text-gray-900">
                              {company.name}
                            </h3>
                            {company.ticker_symbol && (
                              <span className="text-xs font-medium text-gray-600 bg-gray-200 px-2 py-0.5 rounded">
                                {company.ticker_symbol}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="text-xs text-gray-500">
                          {new Date(company.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      
                      {/* Financials for saved companies - Always show */}
                      <div className="mb-3 p-2 bg-white rounded border border-gray-200">
                        <div className="text-xs font-semibold text-gray-700 mb-1">Financials</div>
                        <div className="space-y-1 text-xs">
                          {company.latest_revenue !== null && company.latest_revenue !== undefined ? (
                            <div>
                              <span className="text-gray-600">Revenue (latest annual report):</span>{' '}
                              <span className="font-medium text-gray-900">
                                {formatCurrency(company.latest_revenue)}
                              </span>
                            </div>
                          ) : null}
                          {company.latest_net_income !== null && company.latest_net_income !== undefined ? (
                            <div>
                              <span className="text-gray-600">Net Income (latest annual report):</span>{' '}
                              <span className="font-medium text-gray-900">
                                {formatCurrency(company.latest_net_income)}
                              </span>
                            </div>
                          ) : null}
                          {(company.latest_revenue === null || company.latest_revenue === undefined) &&
                           (company.latest_net_income === null || company.latest_net_income === undefined) && (
                            <span className="text-gray-500 italic">Financial data not available at this time</span>
                          )}
                        </div>
                      </div>
                      <p className="text-gray-700 text-sm mb-3">
                        {company.ai_summary}
                      </p>
                      {company.tags && company.tags.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-4">
                          {company.tags.map((tag, index) => (
                            <span
                              key={index}
                              className="inline-block bg-blue-100 text-blue-800 px-2 py-1 rounded-full text-xs font-medium"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Analyst Notes Section */}
                      <div className="mt-4 pt-4 border-t border-gray-200">
                        <label
                          htmlFor={`notes-${company.id}`}
                          className="block text-sm font-medium text-gray-700 mb-2"
                        >
                          Analyst Notes
                        </label>
                        <textarea
                          id={`notes-${company.id}`}
                          value={notes[company.id] || ''}
                          onChange={(e) =>
                            setNotes((prev) => ({
                              ...prev,
                              [company.id]: e.target.value,
                            }))
                          }
                          placeholder="Add your notes here..."
                          rows={3}
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all resize-y"
                        />
                        <div className="flex items-center justify-between mt-2">
                          <button
                            onClick={() => {
                              if (company.id) {
                                handleSaveNotes(company.id)
                              } else {
                                console.error('Company ID is missing')
                              }
                            }}
                            disabled={savingNotes[company.id] || !company.id}
                            className="px-4 py-1.5 text-sm font-medium text-white bg-gray-700 hover:bg-gray-800 disabled:bg-gray-400 disabled:cursor-not-allowed rounded transition-colors duration-200"
                          >
                            {savingNotes[company.id] ? 'Saving...' : 'Save Notes'}
                          </button>
                          {notesSaved[company.id] && (
                            <span className="text-xs text-green-600">
                              Notes saved
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Footer Disclaimer */}
      <footer className="mt-16 pb-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <p className="text-xs text-gray-400 text-center">
            Demo project for interview purposes. Not affiliated with or endorsed by Stripes.
          </p>
        </div>
      </footer>
    </main>
  )
}
