import {useState}
from "react"

import {
useNavigate
}
from "react-router-dom"


export default function Login(){

const nav=useNavigate()

const [email,setEmail]=useState("")
const [password,setPassword]=useState("")


function login(e){

e.preventDefault()


// Demo role
localStorage.setItem(
"user",
JSON.stringify({
email,
role:"ADMIN"
})
)


nav("/dashboard")

}



return (

<div className="login">


<h1>
🚁 AviCore SMS
</h1>


<p>
Safety Management System
</p>


<form onSubmit={login}>


<input
placeholder="Email"
value={email}
onChange={
e=>setEmail(e.target.value)
}
/>


<input
type="password"
placeholder="Password"
value={password}
onChange={
e=>setPassword(e.target.value)
}
/>


<button>
SIGN IN
</button>


</form>


</div>

)

}