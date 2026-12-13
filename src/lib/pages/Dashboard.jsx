import {
ShieldCheck,
AlertTriangle,
Clock,
CheckCircle
}
from "lucide-react"



export default function Dashboard(){


return (

<div>


<h1>
Safety Dashboard
</h1>


<div className="cards">


<Card
icon={<ShieldCheck/>}
title="Open Report"
value="12"
/>


<Card
icon={<AlertTriangle/>}
title="High Risk"
value="3"
/>


<Card
icon={<Clock/>}
title="Pending CAPA"
value="5"
/>


<Card
icon={<CheckCircle/>}
title="Closed"
value="42"
/>


</div>


</div>

)

}



function Card({icon,title,value}){

return (

<div className="card">

{icon}

<h3>
{title}
</h3>

<strong>
{value}
</strong>


</div>

)

}
