import argparse,requests
p=argparse.ArgumentParser();p.add_argument('--base-url',default='http://localhost:8000');p.add_argument('--diet',default='veg');p.add_argument('--city',default='Bengaluru');p.add_argument('--allergens',default='');p.add_argument('--budget',type=int,default=500);a=p.parse_args()
r=requests.post(a.base_url+'/api/eval/token',json={'diet':a.diet,'city':a.city,'allergens':[x.strip() for x in a.allergens.split(',') if x.strip()],'budget':a.budget});r.raise_for_status();print(r.json()['token'])
