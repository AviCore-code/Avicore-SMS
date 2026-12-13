export async function callAIAnalysis(payload){

const response = await fetch(
 "/functions/v1/ai-safety-analysis",
 {
  method:"POST",
  headers:{
   "Content-Type":"application/json"
  },
  body:JSON.stringify(payload)
 }
)

return await response.json()

}
