'use client'

import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

export default function SalesPage() {
  const [sales, setSales] = useState<any[]>([])
    const [total, setTotal] = useState(0)

      async function loadSales() {
          const { data, error } = await supabase
                .from('orders')
                      .select('*')
                            .order('created_at', { ascending: false })

                                if (error) {
                                      alert(error.message)
                                            return
                                                }

                                                    setSales(data || [])
                                                        setTotal(
                                                              (data || []).reduce(
                                                                      (sum, item) => sum + Number(item.total_mmk || 0),
                                                                              0
                                                                                    )
                                                                                        )
                                                                                          }

                                                                                            useEffect(() => {
                                                                                                loadSales()
                                                                                                  }, [])

                                                                                                    return (
                                                                                                        <main style={{ padding: 20 }}>
                                                                                                              <h1>အရောင်းစာရင်း</h1>
                                                                                                                    <h2>စုစုပေါင်းရောင်းရငွေ: {total.toLocaleString()} MMK</h2>

                                                                                                                          <button onClick={loadSales}>ပြန်စစ်မည်</button>

                                                                                                                                {sales.map((item) => (
                                                                                                                                        <div key={item.id} style={{ padding: 12, borderBottom: '1px solid #ddd' }}>
                                                                                                                                                  <p>Order ID: {item.id}</p>
                                                                                                                                                            <p>ရောင်းရငွေ: {Number(item.total_mmk || 0).toLocaleString()} MMK</p>
                                                                                                                                                                      <p>အခြေအနေ: {item.status}</p>
                                                                                                                                                                              </div>
                                                                                                                                                                                    ))}
                                                                                                                                                                                        </main>
                                                                                                                                                                                          )
                                                                                                                                                                                          }